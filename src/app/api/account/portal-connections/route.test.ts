import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, PATCH } from './route';

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  requireRole: vi.fn(),
  updateMock: vi.fn(),
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    getCurrentAccount: mocks.getCurrentAccount,
    requireRole: mocks.requireRole,
  };
});

describe('/api/account/portal-connections', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('strips legacy plaintext api_key from GET responses', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      accountId: '46a92878-11b4-44ff-a137-77c59a7c6b8d',
      account: {
        portal_connections: {
          '99acres': {
            connected: true,
            key_prefix: 'wacrm_live_12',
            api_key: 'wacrm_live_secret_plaintext',
          },
        },
      },
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.portal_connections['99acres']).toEqual({
      connected: true,
      key_prefix: 'wacrm_live_12',
      has_key: true,
    });
    expect(body.portal_connections['99acres'].api_key).toBeUndefined();
  });

  it('does not persist plaintext api_key in PATCH and strips legacy api_key', async () => {
    let savedPayload: Record<string, unknown> | null = null;
    mocks.updateMock.mockImplementation((payload: Record<string, unknown>) => {
      savedPayload = payload;
      return {
        eq: () => ({
          select: () => ({
            single: vi.fn().mockResolvedValue({
              data: payload,
              error: null,
            }),
          }),
        }),
      };
    });

    mocks.requireRole.mockResolvedValue({
      accountId: 'acc-1',
      account: {
        portal_connections: {
          MagicBricks: {
            connected: false,
            api_key: 'legacy-plaintext-key',
          },
        },
      },
      supabase: {
        from: () => ({
          update: mocks.updateMock,
        }),
      },
    });

    const req = new Request('http://localhost/api/account/portal-connections', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        portal: 'MagicBricks',
        connected: true,
        api_key: 'should-be-ignored',
      }),
    });

    const res = await PATCH(req);
    expect(res.status).toBe(200);
    expect(savedPayload).not.toBeNull();
    const savedConns = (
      savedPayload as unknown as {
        portal_connections: Record<string, Record<string, unknown>>;
      }
    ).portal_connections;
    expect(savedConns.MagicBricks.connected).toBe(true);
    expect(savedConns.MagicBricks.api_key).toBeUndefined();
  });
});
