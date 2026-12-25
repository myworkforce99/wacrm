// ============================================================
// Platform-managed AI resolution & quota enforcement.
//
// Commercial SaaS tenants never supply raw LLM API keys; instead,
// platform operators configure server `.env` keys (`GEMINI_API_KEY`,
// `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_EMBEDDINGS_API_KEY`,
// `PLATFORM_AI_PROVIDER`, `PLATFORM_AI_MODEL`) and optional runtime
// overrides in `platform_settings` via `/super-admin`.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { getLivePlanDefinition } from '@/lib/billing/catalog';
import { getPlatformAiConfig } from '@/lib/platform/config';
import { AI_PROVIDER_DEFAULT_MODEL } from './defaults';
import { AiError, type AiProvider } from './types';
import { supabaseAdmin } from './admin-client';

export interface PlatformAiCredentials {
  provider: AiProvider;
  model: string;
  apiKey: string;
}

export interface PlatformAiSettingsOverride {
  ai_provider: AiProvider | null;
  ai_model: string | null;
}

const PROVIDER_FALLBACK_ORDER: readonly AiProvider[] = [
  'gemini',
  'openai',
  'anthropic',
];

function isValidProvider(value: unknown): value is AiProvider {
  return value === 'openai' || value === 'anthropic' || value === 'gemini';
}

function envKeyForProvider(provider: AiProvider): string | null {
  let raw: string | undefined;
  switch (provider) {
    case 'gemini':
      raw = process.env.GEMINI_API_KEY;
      break;
    case 'openai':
      raw = process.env.OPENAI_API_KEY;
      break;
    case 'anthropic':
      raw = process.env.ANTHROPIC_API_KEY;
      break;
  }
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Pure synchronous resolver from `.env` + optional `platform_settings`
 * overrides. Returns `null` when no platform provider key is configured.
 */
export function resolvePlatformAiCredentials(
  override?: Partial<PlatformAiSettingsOverride> | null
): PlatformAiCredentials | null {
  const overrideProvider = isValidProvider(override?.ai_provider)
    ? override.ai_provider
    : null;
  const envProvider = isValidProvider(process.env.PLATFORM_AI_PROVIDER?.trim())
    ? (process.env.PLATFORM_AI_PROVIDER!.trim() as AiProvider)
    : null;

  const preferredProvider = overrideProvider ?? envProvider;

  const overrideModel =
    typeof override?.ai_model === 'string' && override.ai_model.trim()
      ? override.ai_model.trim()
      : null;
  const envModel = process.env.PLATFORM_AI_MODEL?.trim() || null;

  if (preferredProvider) {
    const key = envKeyForProvider(preferredProvider);
    if (key) {
      return {
        provider: preferredProvider,
        model:
          overrideModel ??
          envModel ??
          AI_PROVIDER_DEFAULT_MODEL[preferredProvider],
        apiKey: key,
      };
    }
  }

  for (const candidate of PROVIDER_FALLBACK_ORDER) {
    const key = envKeyForProvider(candidate);
    if (key) {
      return {
        provider: candidate,
        model:
          overrideModel ?? envModel ?? AI_PROVIDER_DEFAULT_MODEL[candidate],
        apiKey: key,
      };
    }
  }

  return null;
}

/**
 * Resolve the platform embeddings API key from `.env`
 * (`OPENAI_EMBEDDINGS_API_KEY`, falling back to `OPENAI_API_KEY`).
 */
export function resolvePlatformEmbeddingsKey(): string | null {
  const dedicated = process.env.OPENAI_EMBEDDINGS_API_KEY?.trim();
  if (dedicated) return dedicated;
  const openai = process.env.OPENAI_API_KEY?.trim();
  return openai || null;
}

/**
 * Best-effort lookup of `platform_settings` row (`id = 'default'`).
 * Never throws if service-role env vars are absent (e.g. unit tests)
 * or if the table hasn't been migrated yet.
 */
export async function loadPlatformAiSettings(): Promise<PlatformAiSettingsOverride | null> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return null;
  }
  try {
    const { data, error } = await supabaseAdmin()
      .from('platform_settings')
      .select('ai_provider, ai_model')
      .eq('id', 'default')
      .maybeSingle();
    if (error || !data) return null;
    return {
      ai_provider: isValidProvider(data.ai_provider) ? data.ai_provider : null,
      ai_model: typeof data.ai_model === 'string' ? data.ai_model : null,
    };
  } catch {
    return null;
  }
}

/**
 * Resolve platform AI credentials using both `platform_settings` DB
 * overrides (including encrypted DB API keys) and `.env` fallback.
 */
export async function resolvePlatformAiCredentialsWithSettings(): Promise<PlatformAiCredentials | null> {
  const cfg = await getPlatformAiConfig();
  const envProvider = isValidProvider(process.env.PLATFORM_AI_PROVIDER?.trim())
    ? (process.env.PLATFORM_AI_PROVIDER!.trim() as AiProvider)
    : null;
  const preferredProvider = cfg.providerOverride ?? envProvider;
  const modelOverride =
    cfg.modelOverride ?? (process.env.PLATFORM_AI_MODEL?.trim() || null);

  const keyFor = (provider: AiProvider): string | null => {
    switch (provider) {
      case 'gemini':
        return cfg.geminiApiKey;
      case 'openai':
        return cfg.openaiApiKey;
      case 'anthropic':
        return cfg.anthropicApiKey;
    }
  };

  if (preferredProvider) {
    const key = keyFor(preferredProvider);
    if (key) {
      return {
        provider: preferredProvider,
        model: modelOverride ?? AI_PROVIDER_DEFAULT_MODEL[preferredProvider],
        apiKey: key,
      };
    }
  }

  for (const candidate of PROVIDER_FALLBACK_ORDER) {
    const key = keyFor(candidate);
    if (key) {
      return {
        provider: candidate,
        model: modelOverride ?? AI_PROVIDER_DEFAULT_MODEL[candidate],
        apiKey: key,
      };
    }
  }

  return null;
}

/**
 * Resolve the platform embeddings API key from `platform_settings`
 * encrypted secrets or `.env` (`OPENAI_EMBEDDINGS_API_KEY` / `OPENAI_API_KEY`).
 */
export async function resolvePlatformEmbeddingsKeyWithSettings(): Promise<
  string | null
> {
  const cfg = await getPlatformAiConfig();
  return cfg.embeddingsApiKey;
}

/**
 * Effective AI configuration summary (DB + `.env`) for Super Admin ops.
 * Never exposes secret values.
 */
export async function getPlatformAiStatusWithSettings() {
  const cfg = await getPlatformAiConfig();
  return {
    hasGeminiKey: Boolean(cfg.geminiApiKey),
    hasOpenAiKey: Boolean(cfg.openaiApiKey),
    hasAnthropicKey: Boolean(cfg.anthropicApiKey),
    hasEmbeddingsKey: Boolean(cfg.embeddingsApiKey),
    envProvider: isValidProvider(process.env.PLATFORM_AI_PROVIDER?.trim())
      ? (process.env.PLATFORM_AI_PROVIDER!.trim() as AiProvider)
      : null,
    envModel: process.env.PLATFORM_AI_MODEL?.trim() || null,
  };
}

/**
 * Safe summary of server `.env` AI configuration for Super Admin ops.
 * Never exposes secret values.
 */
export function getPlatformAiEnvStatus() {
  return {
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    hasOpenAiKey: Boolean(process.env.OPENAI_API_KEY?.trim()),
    hasAnthropicKey: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    hasEmbeddingsKey: Boolean(resolvePlatformEmbeddingsKey()),
    envProvider: isValidProvider(process.env.PLATFORM_AI_PROVIDER?.trim())
      ? (process.env.PLATFORM_AI_PROVIDER!.trim() as AiProvider)
      : null,
    envModel: process.env.PLATFORM_AI_MODEL?.trim() || null,
  };
}

/**
 * Enforce per-tenant monthly AI token cap (`accounts.ai_monthly_token_limit`
 * when configured by a Super Admin, or the account's `plan_tier` monthly
 * allowance from `plans.ts`).
 *
 * Throws `AiError` (status 429, code `ai_quota_exceeded`) if the workspace
 * has exhausted its monthly allowance.
 */
export async function assertAccountWithinAiQuota(
  db: SupabaseClient,
  accountId: string
): Promise<void> {
  try {
    const { data: acct, error: acctErr } = await db
      .from('accounts')
      .select('ai_monthly_token_limit, plan_tier')
      .eq('id', accountId)
      .maybeSingle();

    if (acctErr || !acct) return;
    const explicitLimit = acct.ai_monthly_token_limit;
    const limit =
      typeof explicitLimit === 'number' && Number.isFinite(explicitLimit)
        ? explicitLimit
        : typeof acct.plan_tier === 'string'
          ? (await getLivePlanDefinition(acct.plan_tier)).monthlyAiTokens
          : null;
    if (limit === null) return;

    if (limit <= 0) {
      throw new AiError(
        'Monthly AI token limit reached for this workspace. Please contact support or upgrade your plan.',
        { code: 'ai_quota_exceeded', status: 429 }
      );
    }

    const now = new Date();
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
    ).toISOString();

    const { data: logs, error: logErr } = await db
      .from('ai_usage_log')
      .select('total_tokens')
      .eq('account_id', accountId)
      .gte('created_at', monthStart);

    if (logErr || !Array.isArray(logs)) return;

    const used = logs.reduce(
      (sum, row) =>
        sum + (typeof row.total_tokens === 'number' ? row.total_tokens : 0),
      0
    );

    if (used >= limit) {
      throw new AiError(
        'Monthly AI token limit reached for this workspace. Please contact support or upgrade your plan.',
        { code: 'ai_quota_exceeded', status: 429 }
      );
    }
  } catch (err) {
    if (err instanceof AiError) throw err;
    console.warn('[ai platform] quota check skipped:', err);
  }
}
