import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockMaybeSingle = vi.fn();

vi.mock('@/lib/auth/super-admin', () => ({
  getSuperAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: mockMaybeSingle,
        }),
      }),
    }),
  }),
}));

import {
  decryptPlatformSecrets,
  getPlatformAiConfig,
  getPlatformBranding,
  getPlatformMetaConfig,
  getPlatformStripeConfig,
  getPublicPlatformConfig,
  getSuperAdminPlatformConfigView,
  invalidatePlatformConfigCache,
} from './config';
import { encryptPlatformSecrets } from './secrets';

describe('platform/config', () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...origEnv };
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role';
    process.env.ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    invalidatePlatformConfigCache();
  });

  it('encrypts and decrypts platform secrets round-trip', () => {
    const enc = encryptPlatformSecrets({
      gemini_api_key: 'AIza-secret-1234',
      stripe_secret_key: 'sk_live_9876',
    });
    expect(enc).toBeTruthy();
    expect(enc).not.toContain('AIza-secret-1234');
    expect(enc).not.toContain('sk_live_9876');

    const dec = decryptPlatformSecrets(enc);
    expect(dec).toEqual({
      gemini_api_key: 'AIza-secret-1234',
      stripe_secret_key: 'sk_live_9876',
    });
  });

  it('prefers DB values over env fallbacks when platform_settings is populated', async () => {
    process.env.GEMINI_API_KEY = 'env-gemini-key';
    process.env.META_APP_ID = 'env-app-id';
    process.env.STRIPE_SECRET_KEY = 'sk_test_env';

    const secretsEnc = encryptPlatformSecrets({
      gemini_api_key: 'db-gemini-key-9999',
      stripe_secret_key: 'sk_live_db_5555',
    });

    mockMaybeSingle.mockResolvedValue({
      data: {
        id: 'default',
        ai_provider: 'gemini',
        ai_model: 'gemini-2.5-pro',
        branding: {
          app_name: 'Acorn Realty CRM',
          support_email: 'help@acorn.in',
        },
        meta_app_id: 'db-app-id',
        meta_es_config_id: 'db-es-id',
        meta_social_config_id: 'db-social-id',
        inbound_email_domain: 'leads.acorn.in',
        vapid_public_key: 'db-vapid-pub',
        stripe_payment_method_types: 'card,upi',
        allowed_invite_hosts: 'crm.acorn.in',
        whatsapp_templates_dry_run: true,
        ai_request_timeout_ms: 45000,
        ai_context_message_limit: 30,
        secrets_enc: secretsEnc,
        updated_at: '2026-12-25T00:00:00.000Z',
      },
      error: null,
    });

    const branding = await getPlatformBranding({ bypassCache: true });
    expect(branding.appName).toBe('Acorn Realty CRM');
    expect(branding.supportEmail).toBe('help@acorn.in');

    const ai = await getPlatformAiConfig();
    expect(ai.geminiApiKey).toBe('db-gemini-key-9999');
    expect(ai.requestTimeoutMs).toBe(45000);
    expect(ai.contextMessageLimit).toBe(30);

    const meta = await getPlatformMetaConfig();
    expect(meta.appId).toBe('db-app-id');
    expect(meta.whatsappTemplatesDryRun).toBe(true);

    const stripe = await getPlatformStripeConfig();
    expect(stripe.secretKey).toBe('sk_live_db_5555');
    expect(stripe.paymentMethodTypes).toBe('card,upi');

    const publicView = await getPublicPlatformConfig();
    expect(publicView.meta_app_id).toBe('db-app-id');
    expect(JSON.stringify(publicView)).not.toContain('db-gemini-key-9999');
    expect(JSON.stringify(publicView)).not.toContain('sk_live_db_5555');

    const adminView = await getSuperAdminPlatformConfigView();
    expect(adminView.secrets.gemini_api_key).toEqual({
      configured: true,
      source: 'db',
      masked: '••••9999',
    });
    expect(JSON.stringify(adminView)).not.toContain('db-gemini-key-9999');
  });

  it('falls back to process.env when DB columns are null', async () => {
    process.env.GEMINI_API_KEY = 'env-gemini-only-1234';
    process.env.META_APP_ID = 'env-app-only';

    mockMaybeSingle.mockResolvedValue({
      data: {
        id: 'default',
        ai_provider: null,
        ai_model: null,
        branding: {},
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
        updated_at: null,
      },
      error: null,
    });

    const ai = await getPlatformAiConfig({ bypassCache: true });
    expect(ai.geminiApiKey).toBe('env-gemini-only-1234');

    const meta = await getPlatformMetaConfig();
    expect(meta.appId).toBe('env-app-only');

    const adminView = await getSuperAdminPlatformConfigView();
    expect(adminView.secrets.gemini_api_key).toEqual({
      configured: true,
      source: 'env',
      masked: '••••1234',
    });
  });
});
