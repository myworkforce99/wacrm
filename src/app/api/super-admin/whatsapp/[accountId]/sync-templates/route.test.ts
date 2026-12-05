import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  decrypt: vi.fn(),
  syncMetaTemplatesToAccount: vi.fn(),
  seedStarterTemplatesForAccount: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

vi.mock('@/lib/whatsapp/encryption', () => ({
  decrypt: mocks.decrypt,
}));

vi.mock('@/lib/whatsapp/templates-provision', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/whatsapp/templates-provision')
  >('@/lib/whatsapp/templates-provision');
  return {
    ...actual,
    syncMetaTemplatesToAccount: mocks.syncMetaTemplatesToAccount,
    seedStarterTemplatesForAccount: mocks.seedStarterTemplatesForAccount,
  };
});

import { POST } from './route';

function makeAdminMock(opts: {
  account?: { id: string; owner_user_id: string } | null;
  config?: { id: string; waba_id: string | null; access_token: string } | null;
}) {
  return {
    from: (table: string) => {
      if (table === 'accounts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({ data: opts.account ?? null, error: null }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({ data: opts.config ?? null, error: null }),
          }),
        }),
      };
    },
  };
}

describe('POST /api/super-admin/whatsapp/[accountId]/sync-templates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await POST(
      new Request(
        'http://localhost/api/super-admin/whatsapp/acc-1/sync-templates',
        { method: 'POST' }
      ),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );
    expect(res.status).toBe(403);
  });

  it('returns 400 if WABA ID is missing', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: makeAdminMock({
        account: { id: 'acc-1', owner_user_id: 'owner-1' },
        config: { id: 'wa-1', waba_id: null, access_token: 'enc' },
      }),
    });
    const res = await POST(
      new Request(
        'http://localhost/api/super-admin/whatsapp/acc-1/sync-templates',
        { method: 'POST' }
      ),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );
    expect(res.status).toBe(400);
  });

  it('decrypts token, syncs Meta templates, and seeds starters when requested', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: makeAdminMock({
        account: { id: 'acc-1', owner_user_id: 'owner-1' },
        config: { id: 'wa-1', waba_id: 'waba-123', access_token: 'enc-tok' },
      }),
    });
    mocks.decrypt.mockReturnValue('plain-meta-token');
    mocks.syncMetaTemplatesToAccount.mockResolvedValue({
      success: true,
      total: 3,
      inserted: 1,
      updated: 2,
      errors: [],
      truncated: false,
      syncedTemplates: [],
    });
    mocks.seedStarterTemplatesForAccount.mockResolvedValue({
      submitted: 2,
      skipped: 2,
      failed: [],
    });

    const res = await POST(
      new Request(
        'http://localhost/api/super-admin/whatsapp/acc-1/sync-templates',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ seedStarters: true }),
        }
      ),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.sync).toMatchObject({ total: 3, inserted: 1, updated: 2 });
    expect(json.starters).toMatchObject({ submitted: 2, skipped: 2 });
    expect(mocks.syncMetaTemplatesToAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acc-1',
        userId: 'owner-1',
        wabaId: 'waba-123',
        accessToken: 'plain-meta-token',
      })
    );
    expect(mocks.seedStarterTemplatesForAccount).toHaveBeenCalledTimes(1);
  });
});
