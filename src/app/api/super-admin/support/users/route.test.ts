import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';
import { GET } from './route';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

describe('GET /api/super-admin/support/users', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await GET(
      new Request('http://localhost/api/super-admin/support/users')
    );
    expect(res.status).toBe(403);
  });

  it('flags unlinked auth.users and marks expired invitations', async () => {
    const pastIso = new Date(Date.now() - 86_400_000).toISOString();
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        auth: {
          admin: {
            listUsers: () =>
              Promise.resolve({
                data: {
                  users: [
                    {
                      id: 'u-orphan',
                      email: 'orphan@example.com',
                      email_confirmed_at: '2026-12-01T00:00:00Z',
                      last_sign_in_at: null,
                      created_at: '2026-12-01T00:00:00Z',
                      user_metadata: { full_name: 'Orphan User' },
                    },
                    {
                      id: 'u-linked',
                      email: 'asha@skyline.in',
                      email_confirmed_at: '2026-11-01T00:00:00Z',
                      last_sign_in_at: '2026-12-05T00:00:00Z',
                      created_at: '2026-11-01T00:00:00Z',
                      user_metadata: {},
                    },
                  ],
                },
                error: null,
              }),
          },
        },
        from: (table: string) => {
          if (table === 'profiles') {
            return {
              select: () =>
                Promise.resolve({
                  data: [
                    {
                      id: 'p-1',
                      user_id: 'u-linked',
                      account_id: 'acc-1',
                      account_role: 'owner',
                      full_name: 'Asha Rao',
                      email: 'asha@skyline.in',
                      is_available: true,
                      created_at: '2026-11-01T00:00:00Z',
                    },
                  ],
                  error: null,
                }),
            };
          }
          if (table === 'accounts') {
            return {
              select: () =>
                Promise.resolve({
                  data: [{ id: 'acc-1', name: 'Skyline Realty' }],
                  error: null,
                }),
            };
          }
          return {
            select: () => ({
              is: () => ({
                order: () => ({
                  limit: () =>
                    Promise.resolve({
                      data: [
                        {
                          id: 'inv-1',
                          account_id: 'acc-1',
                          role: 'agent',
                          label: 'Sales Rep',
                          created_at: '2026-11-20T00:00:00Z',
                          expires_at: pastIso,
                          accepted_at: null,
                        },
                      ],
                      error: null,
                    }),
                }),
              }),
            }),
          };
        },
      },
    });

    const res = await GET(
      new Request('http://localhost/api/super-admin/support/users')
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.unlinked_count).toBe(1);
    expect(json.users[0]).toMatchObject({
      user_id: 'u-orphan',
      is_unlinked: true,
    });
    expect(json.pending_invitations[0]).toMatchObject({
      id: 'inv-1',
      account_name: 'Skyline Realty',
      is_expired: true,
    });
  });
});
