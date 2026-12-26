import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';
import { GET } from './route';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

describe('GET /api/super-admin/audit-logs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await GET(
      new Request('http://localhost/api/super-admin/audit-logs')
    );
    expect(res.status).toBe(403);
  });

  it('returns scrubbed operator audit logs hydrated with workspace name', async () => {
    const chain = {
      eq: () => chain,
      order: () => chain,
      limit: () =>
        Promise.resolve({
          data: [
            {
              id: 'log-1',
              operator_user_id: 'sa-1',
              operator_email: 'ops@propflow.io',
              action: 'tenant.trial_extended',
              target_account_id: 'acc-1',
              target_entity: 'account',
              target_id: 'acc-1',
              metadata: { days: 7, access_token: 'SECRET' },
              ip_address: '203.0.113.1',
              created_at: '2026-12-06T00:00:00Z',
            },
          ],
          error: null,
        }),
    };

    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        from: (table: string) => {
          if (table === 'super_admin_audit_logs') {
            return { select: () => chain };
          }
          return {
            select: () =>
              Promise.resolve({
                data: [{ id: 'acc-1', name: 'Skyline Realty' }],
                error: null,
              }),
          };
        },
      },
    });

    const res = await GET(
      new Request(
        'http://localhost/api/super-admin/audit-logs?action=tenant.trial_extended'
      )
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.logs[0]).toMatchObject({
      id: 'log-1',
      target_account_name: 'Skyline Realty',
    });
    expect(json.logs[0].metadata.access_token).toBe('[REDACTED]');
  });
});
