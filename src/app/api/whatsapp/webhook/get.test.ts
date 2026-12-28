import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  leadsVerifyToken: null as string | null,
  configs: [] as Array<{ id: string; verify_token: string | null }>,
  decryptedTokens: new Map<string, string>(),
}));

vi.mock('@/lib/platform/config', () => ({
  getPlatformMetaConfig: async () => ({
    appId: null,
    appSecretRaw: null,
    esConfigId: null,
    socialConfigId: null,
    leadsVerifyToken: h.leadsVerifyToken,
    whatsappTemplatesDryRun: false,
  }),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from(table: string) {
      if (table === 'whatsapp_config') {
        return {
          select: () => Promise.resolve({ data: h.configs, error: null }),
        };
      }
      return {
        select: () => Promise.resolve({ data: [], error: null }),
      };
    },
  }),
}));

vi.mock('@/lib/whatsapp/encryption', () => ({
  decrypt: (cipher: string) => {
    const plain = h.decryptedTokens.get(cipher);
    if (!plain) throw new Error('decrypt failed');
    return plain;
  },
  encrypt: (plain: string) => `enc:${plain}`,
  isLegacyFormat: () => false,
}));

import { GET } from './route';

function getWebhookRequest(params: Record<string, string>): Request {
  const url = new URL('https://app.smartshiftnow.com/api/whatsapp/webhook');
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  return new Request(url.toString(), { method: 'GET' });
}

describe('GET /api/whatsapp/webhook', () => {
  const originalWaToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  const originalMetaToken = process.env.META_WEBHOOK_VERIFY_TOKEN;

  beforeEach(() => {
    h.leadsVerifyToken = null;
    h.configs = [];
    h.decryptedTokens.clear();
    delete process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
    delete process.env.META_WEBHOOK_VERIFY_TOKEN;
  });

  afterEach(() => {
    if (originalWaToken !== undefined) {
      process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = originalWaToken;
    } else {
      delete process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
    }
    if (originalMetaToken !== undefined) {
      process.env.META_WEBHOOK_VERIFY_TOKEN = originalMetaToken;
    } else {
      delete process.env.META_WEBHOOK_VERIFY_TOKEN;
    }
  });

  it('returns 400 when verification query params are missing', async () => {
    const res = await GET(getWebhookRequest({ 'hub.mode': 'subscribe' }));
    expect(res.status).toBe(400);
  });

  it('verifies with WHATSAPP_WEBHOOK_VERIFY_TOKEN without needing whatsapp_config rows', async () => {
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = 'wa_global_secret';

    const res = await GET(
      getWebhookRequest({
        'hub.mode': 'subscribe',
        'hub.challenge': 'challenge_123',
        'hub.verify_token': 'wa_global_secret',
      })
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/plain');
    expect(await res.text()).toBe('challenge_123');
  });

  it('verifies with META_WEBHOOK_VERIFY_TOKEN when set', async () => {
    process.env.META_WEBHOOK_VERIFY_TOKEN = 'meta_shared_secret';

    const res = await GET(
      getWebhookRequest({
        'hub.mode': 'subscribe',
        'hub.challenge': 'challenge_shared',
        'hub.verify_token': 'meta_shared_secret',
      })
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toBe('challenge_shared');
  });

  it('verifies with platform leadsVerifyToken from Super Admin / META_LEADS_VERIFY_TOKEN', async () => {
    h.leadsVerifyToken = 'platform_meta_verify_token';

    const res = await GET(
      getWebhookRequest({
        'hub.mode': 'subscribe',
        'hub.challenge': 'challenge_platform',
        'hub.verify_token': 'platform_meta_verify_token',
      })
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toBe('challenge_platform');
  });

  it('falls back to decrypted per-account whatsapp_config.verify_token', async () => {
    h.configs = [{ id: 'cfg-1', verify_token: 'cipher-1' }];
    h.decryptedTokens.set('cipher-1', 'tenant_verify_token');

    const res = await GET(
      getWebhookRequest({
        'hub.mode': 'subscribe',
        'hub.challenge': 'challenge_tenant',
        'hub.verify_token': 'tenant_verify_token',
      })
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toBe('challenge_tenant');
  });

  it('returns 403 when verify_token matches neither platform nor tenant tokens', async () => {
    h.leadsVerifyToken = 'platform_meta_verify_token';
    h.configs = [{ id: 'cfg-1', verify_token: 'cipher-1' }];
    h.decryptedTokens.set('cipher-1', 'tenant_verify_token');

    const res = await GET(
      getWebhookRequest({
        'hub.mode': 'subscribe',
        'hub.challenge': 'challenge_fail',
        'hub.verify_token': 'wrong_token',
      })
    );

    expect(res.status).toBe(403);
  });
});
