// ============================================================
// Central Cached Platform Configuration & Encrypted Secrets Loader.
//
// Precedence for every managed setting:
//   DB (`public.platform_settings`, id='default') -> `process.env` -> safe default
//
// All sensitive credentials (AI keys, Stripe keys, Meta App Secret,
// Meta Leads Verify Token, Inbound Email Webhook Secret, VAPID private key)
// are stored in `platform_settings.secrets_enc` encrypted at rest with
// AES-256-GCM using `ENCRYPTION_KEY`.
//
// Fails open to `.env` defaults when Supabase env vars or migration 145
// columns are absent (unit tests / fresh CI environments).
// ============================================================

import { getSuperAdminClient } from '@/lib/auth/super-admin';
import {
  resolveBranding,
  type BrandConfig,
  type BrandOverrides,
} from '@/lib/brand';
import { decrypt } from '@/lib/whatsapp/encryption';
import { invalidatePlatformControlStatusCache } from './status';

export const PLATFORM_SECRET_KEYS = [
  'gemini_api_key',
  'openai_api_key',
  'anthropic_api_key',
  'openai_embeddings_api_key',
  'meta_app_secret',
  'meta_leads_verify_token',
  'stripe_secret_key',
  'stripe_webhook_secret',
  'inbound_email_webhook_secret',
  'vapid_private_key',
] as const;

export type PlatformSecretKey = (typeof PLATFORM_SECRET_KEYS)[number];

export type PlatformSecretsMap = Partial<Record<PlatformSecretKey, string>>;

export interface PlatformConfigRow {
  id: string;
  ai_provider: 'openai' | 'anthropic' | 'gemini' | null;
  ai_model: string | null;
  branding: BrandOverrides | null;
  meta_app_id: string | null;
  meta_es_config_id: string | null;
  meta_social_config_id: string | null;
  inbound_email_domain: string | null;
  vapid_public_key: string | null;
  stripe_payment_method_types: string | null;
  allowed_invite_hosts: string | null;
  whatsapp_templates_dry_run: boolean | null;
  ai_request_timeout_ms: number | null;
  ai_context_message_limit: number | null;
  secrets_enc: string | null;
  updated_at: string | null;
}

const CACHE_TTL_MS = 15_000;
const FETCH_TIMEOUT_MS = 2_500;
const ERROR_COOLDOWN_MS = 5_000;

let cachedRow: PlatformConfigRow | null = null;
let cachedSecrets: PlatformSecretsMap = {};
let cacheExpiresAt = 0;
let inflightLoadPromise: Promise<{
  row: PlatformConfigRow | null;
  secrets: PlatformSecretsMap;
}> | null = null;

/** Invalidate in-process caches after Super Admin configuration updates. */
export function invalidatePlatformConfigCache(): void {
  cachedRow = null;
  cachedSecrets = {};
  cacheExpiresAt = 0;
  inflightLoadPromise = null;
  invalidatePlatformControlStatusCache();
}

function isNetworkFailureMessage(msg: string | null | undefined): boolean {
  if (!msg) return false;
  const lower = msg.toLowerCase();
  return (
    lower.includes('fetch failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('eai_again') ||
    lower.includes('enotfound') ||
    lower.includes('etimedout') ||
    lower.includes('timed out')
  );
}

async function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Platform config request timed out after ${ms}ms`));
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function cleanStr(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed : null;
}

function envStr(name: string): string | null {
  return cleanStr(process.env[name]);
}

function envBool(name: string): boolean {
  const v = process.env[name]?.trim();
  return v === 'true' || v === '1';
}

export function maskSecret(value: string | null | undefined): string | null {
  const v = cleanStr(value);
  if (!v) return null;
  if (v.length <= 6) return '••••••';
  return `••••${v.slice(-4)}`;
}

export function decryptPlatformSecrets(
  secretsEnc: string | null | undefined
): PlatformSecretsMap {
  const raw = cleanStr(secretsEnc);
  if (!raw || !process.env.ENCRYPTION_KEY?.trim()) {
    return {};
  }
  try {
    const json = decrypt(raw);
    const parsed = JSON.parse(json) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const out: PlatformSecretsMap = {};
    for (const key of PLATFORM_SECRET_KEYS) {
      const val = cleanStr(parsed[key]);
      if (val) out[key] = val;
    }
    return out;
  } catch (err) {
    console.warn('[platform/config] Failed to decrypt secrets_enc:', err);
    return {};
  }
}

const PLATFORM_CONFIG_SELECT =
  'id, ai_provider, ai_model, branding, meta_app_id, meta_es_config_id, meta_social_config_id, inbound_email_domain, vapid_public_key, stripe_payment_method_types, allowed_invite_hosts, whatsapp_templates_dry_run, ai_request_timeout_ms, ai_context_message_limit, secrets_enc, updated_at';

export async function loadPlatformConfig(opts?: {
  bypassCache?: boolean;
}): Promise<{ row: PlatformConfigRow | null; secrets: PlatformSecretsMap }> {
  const now = Date.now();
  if (!opts?.bypassCache && cacheExpiresAt > now) {
    return { row: cachedRow, secrets: cachedSecrets };
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return { row: null, secrets: {} };
  }

  if (!opts?.bypassCache && inflightLoadPromise) {
    return inflightLoadPromise;
  }

  const run = async (): Promise<{
    row: PlatformConfigRow | null;
    secrets: PlatformSecretsMap;
  }> => {
    try {
      const admin = getSuperAdminClient();
      const { data, error } = await withTimeout(
        admin
          .from('platform_settings')
          .select(PLATFORM_CONFIG_SELECT)
          .eq('id', 'default')
          .maybeSingle(),
        FETCH_TIMEOUT_MS
      );

      if (error) {
        if (isNetworkFailureMessage(error.message)) {
          cacheExpiresAt = Date.now() + ERROR_COOLDOWN_MS;
          return { row: cachedRow, secrets: cachedSecrets };
        }

        // Fallback to minimal pre-145 select if migration 145 isn't applied yet
        const { data: legacyData, error: legacyError } = await withTimeout(
          admin
            .from('platform_settings')
            .select('id, ai_provider, ai_model, updated_at')
            .eq('id', 'default')
            .maybeSingle(),
          FETCH_TIMEOUT_MS
        );

        if (legacyError && isNetworkFailureMessage(legacyError.message)) {
          cacheExpiresAt = Date.now() + ERROR_COOLDOWN_MS;
          return { row: cachedRow, secrets: cachedSecrets };
        }

        const fallbackRow: PlatformConfigRow | null = legacyData
          ? {
              id: legacyData.id,
              ai_provider: legacyData.ai_provider ?? null,
              ai_model: legacyData.ai_model ?? null,
              branding: null,
              meta_app_id: null,
              meta_es_config_id: null,
              meta_social_config_id: null,
              inbound_email_domain: null,
              vapid_public_key: null,
              stripe_payment_method_types: null,
              allowed_invite_hosts: null,
              whatsapp_templates_dry_run: null,
              ai_request_timeout_ms: null,
              ai_context_message_limit: null,
              secrets_enc: null,
              updated_at: legacyData.updated_at ?? null,
            }
          : null;

        cachedRow = fallbackRow;
        cachedSecrets = {};
        cacheExpiresAt = Date.now() + CACHE_TTL_MS;
        return { row: fallbackRow, secrets: {} };
      }

      const row = (data as PlatformConfigRow | null) ?? null;
      const secrets = decryptPlatformSecrets(row?.secrets_enc);

      cachedRow = row;
      cachedSecrets = secrets;
      cacheExpiresAt = Date.now() + CACHE_TTL_MS;
      return { row, secrets };
    } catch {
      cacheExpiresAt = Date.now() + ERROR_COOLDOWN_MS;
      return { row: cachedRow, secrets: cachedSecrets };
    } finally {
      inflightLoadPromise = null;
    }
  };

  const promise = run();
  if (!opts?.bypassCache) {
    inflightLoadPromise = promise;
  }
  return promise;
}

export async function getPlatformBranding(opts?: {
  bypassCache?: boolean;
}): Promise<BrandConfig> {
  const { row } = await loadPlatformConfig(opts);
  return resolveBranding(row?.branding ?? null);
}

export interface PlatformMetaConfig {
  appId: string | null;
  appSecretRaw: string | null;
  esConfigId: string | null;
  socialConfigId: string | null;
  leadsVerifyToken: string | null;
  whatsappTemplatesDryRun: boolean;
}

export async function getPlatformMetaConfig(opts?: {
  bypassCache?: boolean;
}): Promise<PlatformMetaConfig> {
  const { row, secrets } = await loadPlatformConfig(opts);
  return {
    appId:
      cleanStr(row?.meta_app_id) ??
      envStr('META_APP_ID') ??
      envStr('NEXT_PUBLIC_META_APP_ID'),
    appSecretRaw: secrets.meta_app_secret ?? envStr('META_APP_SECRET'),
    esConfigId:
      cleanStr(row?.meta_es_config_id) ??
      envStr('NEXT_PUBLIC_META_ES_CONFIG_ID'),
    socialConfigId:
      cleanStr(row?.meta_social_config_id) ??
      envStr('NEXT_PUBLIC_META_SOCIAL_CONFIG_ID') ??
      envStr('META_SOCIAL_CONFIG_ID'),
    leadsVerifyToken:
      secrets.meta_leads_verify_token ?? envStr('META_LEADS_VERIFY_TOKEN'),
    whatsappTemplatesDryRun:
      typeof row?.whatsapp_templates_dry_run === 'boolean'
        ? row.whatsapp_templates_dry_run
        : envBool('WHATSAPP_TEMPLATES_DRY_RUN'),
  };
}

export interface PlatformAiFullConfig {
  providerOverride: 'openai' | 'anthropic' | 'gemini' | null;
  modelOverride: string | null;
  geminiApiKey: string | null;
  openaiApiKey: string | null;
  anthropicApiKey: string | null;
  embeddingsApiKey: string | null;
  requestTimeoutMs: number | null;
  contextMessageLimit: number | null;
}

export async function getPlatformAiConfig(opts?: {
  bypassCache?: boolean;
}): Promise<PlatformAiFullConfig> {
  const { row, secrets } = await loadPlatformConfig(opts);
  const openaiKey = secrets.openai_api_key ?? envStr('OPENAI_API_KEY');
  const dedicatedEmbeddings =
    secrets.openai_embeddings_api_key ?? envStr('OPENAI_EMBEDDINGS_API_KEY');

  return {
    providerOverride: row?.ai_provider ?? null,
    modelOverride: cleanStr(row?.ai_model),
    geminiApiKey: secrets.gemini_api_key ?? envStr('GEMINI_API_KEY'),
    openaiApiKey: openaiKey,
    anthropicApiKey: secrets.anthropic_api_key ?? envStr('ANTHROPIC_API_KEY'),
    embeddingsApiKey: dedicatedEmbeddings ?? openaiKey,
    requestTimeoutMs:
      typeof row?.ai_request_timeout_ms === 'number' &&
      Number.isFinite(row.ai_request_timeout_ms)
        ? row.ai_request_timeout_ms
        : null,
    contextMessageLimit:
      typeof row?.ai_context_message_limit === 'number' &&
      Number.isFinite(row.ai_context_message_limit)
        ? row.ai_context_message_limit
        : null,
  };
}

export interface PlatformStripeConfig {
  secretKey: string | null;
  webhookSecret: string | null;
  paymentMethodTypes: string | null;
}

export async function getPlatformStripeConfig(opts?: {
  bypassCache?: boolean;
}): Promise<PlatformStripeConfig> {
  const { row, secrets } = await loadPlatformConfig(opts);
  return {
    secretKey: secrets.stripe_secret_key ?? envStr('STRIPE_SECRET_KEY'),
    webhookSecret:
      secrets.stripe_webhook_secret ?? envStr('STRIPE_WEBHOOK_SECRET'),
    paymentMethodTypes:
      cleanStr(row?.stripe_payment_method_types) ??
      envStr('STRIPE_PAYMENT_METHOD_TYPES'),
  };
}

export interface PlatformInboundEmailConfig {
  domain: string | null;
  webhookSecret: string | null;
}

export async function getPlatformInboundEmailConfig(opts?: {
  bypassCache?: boolean;
}): Promise<PlatformInboundEmailConfig> {
  const { row, secrets } = await loadPlatformConfig(opts);
  return {
    domain:
      cleanStr(row?.inbound_email_domain) ?? envStr('INBOUND_EMAIL_DOMAIN'),
    webhookSecret:
      secrets.inbound_email_webhook_secret ??
      envStr('INBOUND_EMAIL_WEBHOOK_SECRET'),
  };
}

export interface PlatformPushConfig {
  vapidPublicKey: string | null;
  vapidPrivateKey: string | null;
  subject: string;
}

export async function getPlatformPushConfig(opts?: {
  bypassCache?: boolean;
}): Promise<PlatformPushConfig> {
  const { row, secrets } = await loadPlatformConfig(opts);
  const branding = resolveBranding(row?.branding ?? null);
  return {
    vapidPublicKey:
      cleanStr(row?.vapid_public_key) ?? envStr('NEXT_PUBLIC_VAPID_PUBLIC_KEY'),
    vapidPrivateKey: secrets.vapid_private_key ?? envStr('VAPID_PRIVATE_KEY'),
    subject: `mailto:${branding.supportEmail}`,
  };
}

export async function getPlatformSecurityConfig(opts?: {
  bypassCache?: boolean;
}): Promise<{ allowedInviteHosts: readonly string[] | null }> {
  const { row } = await loadPlatformConfig(opts);
  const raw =
    cleanStr(row?.allowed_invite_hosts) ?? envStr('ALLOWED_INVITE_HOSTS');
  if (!raw) return { allowedInviteHosts: null };
  const list = raw
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return { allowedInviteHosts: list.length > 0 ? list : null };
}

export interface PublicPlatformConfig {
  branding: BrandConfig;
  meta_app_id: string | null;
  meta_es_config_id: string | null;
  meta_social_config_id: string | null;
  vapid_public_key: string | null;
  inbound_email_domain: string | null;
}

/**
 * Non-secret public projection exposed via `/api/platform/status` so client
 * components (Embedded Signup, Web Push, Branding) work without build-time
 * `NEXT_PUBLIC_*` rebuilds.
 */
export async function getPublicPlatformConfig(opts?: {
  bypassCache?: boolean;
}): Promise<PublicPlatformConfig> {
  const [branding, meta, push, inbound] = await Promise.all([
    getPlatformBranding(opts),
    getPlatformMetaConfig(opts),
    getPlatformPushConfig(opts),
    getPlatformInboundEmailConfig(opts),
  ]);

  return {
    branding,
    meta_app_id: meta.appId,
    meta_es_config_id: meta.esConfigId,
    meta_social_config_id: meta.socialConfigId,
    vapid_public_key: push.vapidPublicKey,
    inbound_email_domain: inbound.domain,
  };
}

export interface SecretFieldStatus {
  configured: boolean;
  source: 'db' | 'env' | 'none';
  masked: string | null;
}

const SECRET_ENV_MAP: Record<PlatformSecretKey, string> = {
  gemini_api_key: 'GEMINI_API_KEY',
  openai_api_key: 'OPENAI_API_KEY',
  anthropic_api_key: 'ANTHROPIC_API_KEY',
  openai_embeddings_api_key: 'OPENAI_EMBEDDINGS_API_KEY',
  meta_app_secret: 'META_APP_SECRET',
  meta_leads_verify_token: 'META_LEADS_VERIFY_TOKEN',
  stripe_secret_key: 'STRIPE_SECRET_KEY',
  stripe_webhook_secret: 'STRIPE_WEBHOOK_SECRET',
  inbound_email_webhook_secret: 'INBOUND_EMAIL_WEBHOOK_SECRET',
  vapid_private_key: 'VAPID_PRIVATE_KEY',
};

export async function getSuperAdminPlatformConfigView() {
  const { row, secrets } = await loadPlatformConfig({ bypassCache: true });
  const effectiveBranding = resolveBranding(row?.branding ?? null);

  const secretStatus = {} as Record<PlatformSecretKey, SecretFieldStatus>;
  for (const key of PLATFORM_SECRET_KEYS) {
    const dbVal = cleanStr(secrets[key]);
    const envVal = envStr(SECRET_ENV_MAP[key]);
    if (dbVal) {
      secretStatus[key] = {
        configured: true,
        source: 'db',
        masked: maskSecret(dbVal),
      };
    } else if (envVal) {
      secretStatus[key] = {
        configured: true,
        source: 'env',
        masked: maskSecret(envVal),
      };
    } else {
      secretStatus[key] = {
        configured: false,
        source: 'none',
        masked: null,
      };
    }
  }

  return {
    branding: {
      app_name: cleanStr(row?.branding?.app_name) ?? '',
      app_short_name: cleanStr(row?.branding?.app_short_name) ?? '',
      app_domain: cleanStr(row?.branding?.app_domain) ?? '',
      legal_entity: cleanStr(row?.branding?.legal_entity) ?? '',
      support_email: cleanStr(row?.branding?.support_email) ?? '',
      privacy_email: cleanStr(row?.branding?.privacy_email) ?? '',
      legal_email: cleanStr(row?.branding?.legal_email) ?? '',
      company_address: cleanStr(row?.branding?.company_address) ?? '',
      support_phone: cleanStr(row?.branding?.support_phone) ?? '',
      legal_jurisdiction: cleanStr(row?.branding?.legal_jurisdiction) ?? '',
    },
    effective_branding: effectiveBranding,
    meta_app_id: cleanStr(row?.meta_app_id) ?? '',
    meta_es_config_id: cleanStr(row?.meta_es_config_id) ?? '',
    meta_social_config_id: cleanStr(row?.meta_social_config_id) ?? '',
    inbound_email_domain: cleanStr(row?.inbound_email_domain) ?? '',
    vapid_public_key: cleanStr(row?.vapid_public_key) ?? '',
    stripe_payment_method_types:
      cleanStr(row?.stripe_payment_method_types) ?? '',
    allowed_invite_hosts: cleanStr(row?.allowed_invite_hosts) ?? '',
    whatsapp_templates_dry_run:
      typeof row?.whatsapp_templates_dry_run === 'boolean'
        ? row.whatsapp_templates_dry_run
        : null,
    ai_request_timeout_ms: row?.ai_request_timeout_ms ?? null,
    ai_context_message_limit: row?.ai_context_message_limit ?? null,
    effective: {
      meta_app_id:
        cleanStr(row?.meta_app_id) ??
        envStr('META_APP_ID') ??
        envStr('NEXT_PUBLIC_META_APP_ID'),
      meta_es_config_id:
        cleanStr(row?.meta_es_config_id) ??
        envStr('NEXT_PUBLIC_META_ES_CONFIG_ID'),
      meta_social_config_id:
        cleanStr(row?.meta_social_config_id) ??
        envStr('NEXT_PUBLIC_META_SOCIAL_CONFIG_ID') ??
        envStr('META_SOCIAL_CONFIG_ID'),
      inbound_email_domain:
        cleanStr(row?.inbound_email_domain) ?? envStr('INBOUND_EMAIL_DOMAIN'),
      vapid_public_key:
        cleanStr(row?.vapid_public_key) ??
        envStr('NEXT_PUBLIC_VAPID_PUBLIC_KEY'),
      stripe_payment_method_types:
        cleanStr(row?.stripe_payment_method_types) ??
        envStr('STRIPE_PAYMENT_METHOD_TYPES'),
      allowed_invite_hosts:
        cleanStr(row?.allowed_invite_hosts) ?? envStr('ALLOWED_INVITE_HOSTS'),
      whatsapp_templates_dry_run:
        typeof row?.whatsapp_templates_dry_run === 'boolean'
          ? row.whatsapp_templates_dry_run
          : envBool('WHATSAPP_TEMPLATES_DRY_RUN'),
      ai_request_timeout_ms:
        row?.ai_request_timeout_ms ??
        (Number(process.env.AI_REQUEST_TIMEOUT_MS) > 0
          ? Number(process.env.AI_REQUEST_TIMEOUT_MS)
          : 30_000),
      ai_context_message_limit:
        row?.ai_context_message_limit ??
        (Number(process.env.AI_CONTEXT_MESSAGE_LIMIT) > 0
          ? Math.floor(Number(process.env.AI_CONTEXT_MESSAGE_LIMIT))
          : 20),
    },
    secrets: secretStatus,
    encryption_key_configured: Boolean(envStr('ENCRYPTION_KEY')),
    updated_at: row?.updated_at ?? null,
  };
}
