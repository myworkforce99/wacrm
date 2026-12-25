import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  recordSuperAdminAudit: vi.fn(),
  loadPlatformConfig: vi.fn(),
  getSuperAdminPlatformConfigView: vi.fn(),
  invalidatePlatformConfigCache: vi.fn(),
  encryptPlatformSecrets: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

vi.mock('@/lib/super-admin/audit', () => ({
  recordSuperAdminAudit: mocks.recordSuperAdminAudit,
}));

vi.mock('@/lib/platform/config', () => ({
  PLATFORM_SECRET_KEYS: [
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
  ],
  loadPlatformConfig: mocks.loadPlatformConfig,
  getSuperAdminPlatformConfigView: mocks.getSuperAdminPlatformConfigView,
  invalidatePlatformConfigCache: mocks.invalidatePlatformConfigCache,
}));

vi.mock('@/lib/platform/secrets', () => ({
  encryptPlatformSecrets: mocks.encryptPlatformSecrets,
}));

import { GET, PATCH } from './route';

describe('/api/super-admin/platform-config', () => {
  const upsertMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    upsertMock.mockResolvedValue({ error: null });
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@example.com',
      admin: {
        from: () => ({
          upsert: upsertMock,
        }),
      },
    });
    mocks.loadPlatformConfig.mockResolvedValue({
      row: { branding: { app_name: 'OldBrand' } },
      secrets: { gemini_api_key: 'old-gem' },
    });
    mocks.encryptPlatformSecrets.mockReturnValue('iv:ct:tag');
    mocks.getSuperAdminPlatformConfigView.mockResolvedValue({
      branding: { app_name: 'NewBrand' },
      secrets: {
        gemini_api_key: { configured: true, source: 'db', masked: '••••newk' },
      },
    });
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValueOnce(new ForbiddenError());
    const res = await GET();
    expect(res.status).toBe(403);
  });

  it('merges encrypted secrets, invalidates cache, and omits secret values from audit logs', async () => {
    const req = new Request(
      'http://localhost/api/super-admin/platform-config',
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branding: { app_name: 'NewBrand' },
          meta_app_id: '123456789',
          secrets: {
            openai_api_key: 'sk-live-super-secret-newk',
          },
          clear_secrets: ['gemini_api_key'],
        }),
      }
    );

    const res = await PATCH(req);
    expect(res.status).toBe(200);

    expect(mocks.encryptPlatformSecrets).toHaveBeenCalledWith({
      openai_api_key: 'sk-live-super-secret-newk',
    });
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'default',
        meta_app_id: '123456789',
        secrets_enc: 'iv:ct:tag',
        branding: { app_name: 'NewBrand' },
      }),
      { onConflict: 'id' }
    );
    expect(mocks.invalidatePlatformConfigCache).toHaveBeenCalled();

    const auditArg = mocks.recordSuperAdminAudit.mock.calls[0]?.[0];
    expect(auditArg.action).toBe('platform_config.updated');
    expect(JSON.stringify(auditArg.metadata)).not.toContain(
      'sk-live-super-secret-newk'
    );
    expect(auditArg.metadata.updated_secret_keys).toEqual(['openai_api_key']);
    expect(auditArg.metadata.cleared_secret_keys).toEqual(['gemini_api_key']);
  });
});
