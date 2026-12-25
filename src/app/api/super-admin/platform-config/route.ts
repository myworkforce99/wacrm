import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import {
  getSuperAdminPlatformConfigView,
  invalidatePlatformConfigCache,
  loadPlatformConfig,
  PLATFORM_SECRET_KEYS,
  type PlatformSecretKey,
  type PlatformSecretsMap,
} from '@/lib/platform/config';
import { encryptPlatformSecrets } from '@/lib/platform/secrets';
import { recordSuperAdminAudit } from '@/lib/super-admin/audit';

const BrandingPatchSchema = z
  .object({
    app_name: z.string().trim().max(80).nullable().optional(),
    app_short_name: z.string().trim().max(40).nullable().optional(),
    app_domain: z.string().trim().max(120).nullable().optional(),
    legal_entity: z.string().trim().max(120).nullable().optional(),
    support_email: z.string().trim().max(120).nullable().optional(),
    privacy_email: z.string().trim().max(120).nullable().optional(),
    legal_email: z.string().trim().max(120).nullable().optional(),
    company_address: z.string().trim().max(240).nullable().optional(),
    support_phone: z.string().trim().max(60).nullable().optional(),
    legal_jurisdiction: z.string().trim().max(120).nullable().optional(),
  })
  .optional();

const SecretsPatchSchema = z
  .object({
    gemini_api_key: z.string().trim().max(300).optional(),
    openai_api_key: z.string().trim().max(300).optional(),
    anthropic_api_key: z.string().trim().max(300).optional(),
    openai_embeddings_api_key: z.string().trim().max(300).optional(),
    meta_app_secret: z.string().trim().max(500).optional(),
    meta_leads_verify_token: z.string().trim().max(200).optional(),
    stripe_secret_key: z.string().trim().max(300).optional(),
    stripe_webhook_secret: z.string().trim().max(300).optional(),
    inbound_email_webhook_secret: z.string().trim().max(300).optional(),
    vapid_private_key: z.string().trim().max(300).optional(),
  })
  .optional();

const PlatformConfigPatchSchema = z.object({
  branding: BrandingPatchSchema,
  meta_app_id: z.string().trim().max(80).nullable().optional(),
  meta_es_config_id: z.string().trim().max(80).nullable().optional(),
  meta_social_config_id: z.string().trim().max(80).nullable().optional(),
  inbound_email_domain: z.string().trim().max(160).nullable().optional(),
  vapid_public_key: z.string().trim().max(300).nullable().optional(),
  stripe_payment_method_types: z.string().trim().max(200).nullable().optional(),
  allowed_invite_hosts: z.string().trim().max(500).nullable().optional(),
  whatsapp_templates_dry_run: z.boolean().nullable().optional(),
  ai_request_timeout_ms: z
    .number()
    .int()
    .min(1000)
    .max(120000)
    .nullable()
    .optional(),
  ai_context_message_limit: z
    .number()
    .int()
    .min(1)
    .max(200)
    .nullable()
    .optional(),
  secrets: SecretsPatchSchema,
  clear_secrets: z.array(z.enum(PLATFORM_SECRET_KEYS)).optional(),
});

function normalizeNullableString(
  val: string | null | undefined
): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed : null;
}

/**
 * GET /api/super-admin/platform-config
 *
 * Returns non-secret platform configuration values, effective resolved
 * values, and safe masked/source metadata for all encrypted platform secrets.
 * Never returns plaintext secrets.
 */
export async function GET() {
  try {
    await requireSuperAdmin();
    const view = await getSuperAdminPlatformConfigView();
    return NextResponse.json(view);
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * PATCH /api/super-admin/platform-config
 *
 * Partially updates non-secret runtime settings and/or merges encrypted
 * secrets in `platform_settings` (`id = 'default'`).
 */
export async function PATCH(request: Request) {
  try {
    const { admin, userId, email } = await requireSuperAdmin();

    const rawBody = await request.json().catch(() => null);
    const parsed = PlatformConfigPatchSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            'Invalid platform config payload',
        },
        { status: 400 }
      );
    }

    const patch = parsed.data;
    const hasSecretEdits =
      (patch.secrets &&
        Object.values(patch.secrets).some(
          (v) => typeof v === 'string' && v.trim().length > 0
        )) ||
      (patch.clear_secrets && patch.clear_secrets.length > 0);

    if (hasSecretEdits && !process.env.ENCRYPTION_KEY?.trim()) {
      return NextResponse.json(
        {
          error:
            'ENCRYPTION_KEY is not configured on the server; cannot encrypt platform secrets.',
        },
        { status: 503 }
      );
    }

    const current = await loadPlatformConfig({ bypassCache: true });
    const now = new Date().toISOString();

    const updateRow: Record<string, unknown> = {
      id: 'default',
      updated_by: userId,
      updated_at: now,
    };

    if (patch.branding !== undefined) {
      const prevBranding = current.row?.branding ?? {};
      const nextBranding: Record<string, string> = {};
      const merged: Record<string, string | null | undefined> = {
        ...prevBranding,
        ...patch.branding,
      };
      for (const [k, v] of Object.entries(merged)) {
        const clean = normalizeNullableString(v);
        if (clean) nextBranding[k] = clean;
      }
      updateRow.branding = nextBranding;
    }

    if (patch.meta_app_id !== undefined) {
      updateRow.meta_app_id = normalizeNullableString(patch.meta_app_id);
    }
    if (patch.meta_es_config_id !== undefined) {
      updateRow.meta_es_config_id = normalizeNullableString(
        patch.meta_es_config_id
      );
    }
    if (patch.meta_social_config_id !== undefined) {
      updateRow.meta_social_config_id = normalizeNullableString(
        patch.meta_social_config_id
      );
    }
    if (patch.inbound_email_domain !== undefined) {
      updateRow.inbound_email_domain = normalizeNullableString(
        patch.inbound_email_domain
      );
    }
    if (patch.vapid_public_key !== undefined) {
      updateRow.vapid_public_key = normalizeNullableString(
        patch.vapid_public_key
      );
    }
    if (patch.stripe_payment_method_types !== undefined) {
      updateRow.stripe_payment_method_types = normalizeNullableString(
        patch.stripe_payment_method_types
      );
    }
    if (patch.allowed_invite_hosts !== undefined) {
      updateRow.allowed_invite_hosts = normalizeNullableString(
        patch.allowed_invite_hosts
      );
    }
    if (patch.whatsapp_templates_dry_run !== undefined) {
      updateRow.whatsapp_templates_dry_run = patch.whatsapp_templates_dry_run;
    }
    if (patch.ai_request_timeout_ms !== undefined) {
      updateRow.ai_request_timeout_ms = patch.ai_request_timeout_ms;
    }
    if (patch.ai_context_message_limit !== undefined) {
      updateRow.ai_context_message_limit = patch.ai_context_message_limit;
    }

    const updatedSecretKeys: PlatformSecretKey[] = [];
    const clearedSecretKeys: PlatformSecretKey[] = [];

    if (hasSecretEdits) {
      const nextSecrets: PlatformSecretsMap = { ...current.secrets };
      if (patch.clear_secrets) {
        for (const key of patch.clear_secrets) {
          if (key in nextSecrets) {
            delete nextSecrets[key];
          }
          clearedSecretKeys.push(key);
        }
      }
      if (patch.secrets) {
        for (const key of PLATFORM_SECRET_KEYS) {
          const val = normalizeNullableString(patch.secrets[key]);
          if (val) {
            nextSecrets[key] = val;
            updatedSecretKeys.push(key);
          }
        }
      }
      updateRow.secrets_enc = encryptPlatformSecrets(nextSecrets);
    }

    const { error } = await admin
      .from('platform_settings')
      .upsert(updateRow, { onConflict: 'id' });

    if (error) {
      console.error('[super-admin/platform-config PATCH] upsert error:', error);
      return NextResponse.json(
        { error: 'Failed to save platform configuration' },
        { status: 500 }
      );
    }

    invalidatePlatformConfigCache();

    // Never log secret values in audit metadata — only field names!
    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail: email,
      action: 'platform_config.updated',
      targetEntity: 'platform_settings',
      targetId: 'default',
      metadata: {
        updated_fields: Object.keys(updateRow).filter(
          (k) =>
            k !== 'id' &&
            k !== 'updated_by' &&
            k !== 'updated_at' &&
            k !== 'secrets_enc'
        ),
        updated_secret_keys: updatedSecretKeys,
        cleared_secret_keys: clearedSecretKeys,
      },
      request,
    });

    const view = await getSuperAdminPlatformConfigView();
    return NextResponse.json(view);
  } catch (err) {
    return toErrorResponse(err);
  }
}
