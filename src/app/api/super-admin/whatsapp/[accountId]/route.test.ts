import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  updateCalls: vi.fn(),
  verifyPhoneNumber: vi.fn(),
  listWabaPhoneNumbers: vi.fn(),
  subscribeWabaToApp: vi.fn(),
  registerPhoneNumber: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

vi.mock('@/lib/whatsapp/encryption', () => ({
  decrypt: (val: string) => val.replace(/^enc:/, ''),
  encrypt: (val: string) => `enc:${val}`,
}));

vi.mock('@/lib/whatsapp/meta-api', () => ({
  getSubscribedApps: vi.fn(),
  listWabaPhoneNumbers: mocks.listWabaPhoneNumbers,
  registerPhoneNumber: mocks.registerPhoneNumber,
  subscribeWabaToApp: mocks.subscribeWabaToApp,
  verifyPhoneNumber: mocks.verifyPhoneNumber,
}));

vi.mock('@/lib/whatsapp/templates-provision', () => ({
  provisionTemplatesAfterConnect: vi.fn().mockResolvedValue(undefined),
}));

import { POST } from './route';

describe('POST /api/super-admin/whatsapp/[accountId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyPhoneNumber.mockResolvedValue({
      display_phone_number: '+91 98765 43210',
      verified_name: 'Skyline',
    });
    mocks.listWabaPhoneNumbers.mockResolvedValue([{ id: '222333444' }]);
    mocks.subscribeWabaToApp.mockResolvedValue(undefined);
  });

  it('clears registered_at and marks disconnected when phone_number_id changes without a PIN', async () => {
    let whatsappSelectCall = 0;

    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@example.com',
      admin: {
        from: (table: string) => {
          if (table === 'accounts') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: () =>
                    Promise.resolve({
                      data: { id: 'acc-1', owner_user_id: 'owner-1' },
                      error: null,
                    }),
                }),
              }),
            };
          }
          if (table === 'super_admin_audit_logs') {
            return { insert: () => Promise.resolve({ error: null }) };
          }
          if (table === 'whatsapp_config') {
            return {
              select: () => {
                whatsappSelectCall += 1;
                if (whatsappSelectCall === 1) {
                  return {
                    eq: () => ({
                      maybeSingle: () =>
                        Promise.resolve({
                          data: {
                            id: 'wa-1',
                            access_token: 'enc:old_tok',
                            verify_token: 'enc:vt',
                            registered_at: '2026-11-01T00:00:00Z',
                            phone_number_id: '111000111',
                          },
                          error: null,
                        }),
                    }),
                  };
                }
                return {
                  eq: () => ({
                    neq: () => ({
                      maybeSingle: () =>
                        Promise.resolve({ data: null, error: null }),
                    }),
                  }),
                };
              },
              update: (payload: Record<string, unknown>) => {
                mocks.updateCalls(payload);
                return {
                  eq: () => Promise.resolve({ error: null }),
                };
              },
            };
          }
          return {};
        },
      },
    });

    const res = await POST(
      new Request('http://localhost/api/super-admin/whatsapp/acc-1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone_number_id: '222333444',
          waba_id: '999888777',
          access_token: 'EAAG_new_token',
        }),
      }),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.registered).toBe(false);
    expect(mocks.registerPhoneNumber).not.toHaveBeenCalled();
    expect(mocks.updateCalls).toHaveBeenCalledWith(
      expect.objectContaining({
        phone_number_id: '222333444',
        status: 'disconnected',
        connected_at: null,
        registered_at: null,
      })
    );
  });
});
