import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';
import { GET } from './route';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

describe('GET /api/super-admin/compliance/deletions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await GET(
      new Request('http://localhost/api/super-admin/compliance/deletions')
    );
    expect(res.status).toBe(403);
  });

  it('returns Meta GDPR data deletion callback queue', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        from: () => ({
          select: () => ({
            order: () => ({
              limit: () =>
                Promise.resolve({
                  data: [
                    {
                      id: 'del-1',
                      confirmation_code: 'DEL-2026-ABCD1234',
                      platform: 'meta',
                      platform_user_id: 'fb-user-99',
                      status: 'completed',
                      affected_accounts: 1,
                      requested_at: '2026-12-05T12:00:00Z',
                      completed_at: '2026-12-05T12:00:01Z',
                    },
                  ],
                  error: null,
                }),
            }),
          }),
        }),
      },
    });

    const res = await GET(
      new Request('http://localhost/api/super-admin/compliance/deletions')
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.requests).toHaveLength(1);
    expect(json.requests[0].confirmation_code).toBe('DEL-2026-ABCD1234');
  });
});
