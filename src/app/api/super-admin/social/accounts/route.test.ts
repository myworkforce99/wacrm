import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';
import { GET } from './route';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  socialSelect: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

describe('GET /api/super-admin/social/accounts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await GET(
      new Request('http://localhost/api/super-admin/social/accounts')
    );
    expect(res.status).toBe(403);
  });

  it('returns inactive and expiring social accounts without access_token_enc', async () => {
    const now = Date.now();
    const soonIso = new Date(now + 24 * 3_600_000).toISOString();
    const pastIso = new Date(now - 5 * 3_600_000).toISOString();

    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        from: (table: string) => {
          if (table === 'social_accounts') {
            return {
              select: (cols: string) => {
                mocks.socialSelect(cols);
                return {
                  or: () => ({
                    order: () => ({
                      limit: () =>
                        Promise.resolve({
                          data: [
                            {
                              id: 'soc-1',
                              account_id: 'acc-1',
                              platform: 'instagram',
                              display_name: '@skyline',
                              platform_user_id: 'ig-1',
                              token_expires_at: soonIso,
                              avatar_url: null,
                              is_active: true,
                              created_at: '2026-11-01T00:00:00Z',
                              updated_at: '2026-12-01T00:00:00Z',
                            },
                            {
                              id: 'soc-2',
                              account_id: 'acc-2',
                              platform: 'facebook',
                              display_name: 'Metro Page',
                              platform_user_id: 'fb-2',
                              token_expires_at: pastIso,
                              avatar_url: null,
                              is_active: false,
                              created_at: '2026-11-01T00:00:00Z',
                              updated_at: '2026-12-01T00:00:00Z',
                            },
                          ],
                          error: null,
                        }),
                    }),
                  }),
                };
              },
            };
          }
          return {
            select: () =>
              Promise.resolve({
                data: [
                  { id: 'acc-1', name: 'Skyline Realty' },
                  { id: 'acc-2', name: 'Metro Homes' },
                ],
                error: null,
              }),
          };
        },
      },
    });

    const res = await GET(
      new Request(
        'http://localhost/api/super-admin/social/accounts?expiringWithinDays=7'
      )
    );
    expect(res.status).toBe(200);
    expect(mocks.socialSelect.mock.calls[0]?.[0]).not.toContain(
      'access_token_enc'
    );

    const json = await res.json();
    expect(json.total_flagged).toBe(2);
    expect(json.accounts[0]).toMatchObject({
      id: 'soc-1',
      account_name: 'Skyline Realty',
      health_status: 'expiring_soon',
    });
    expect(json.accounts[1]).toMatchObject({
      id: 'soc-2',
      account_name: 'Metro Homes',
      health_status: 'disconnected',
    });
  });
});
