import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  upsertMock: vi.fn(),
  deleteEqMock: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/super-admin')>(
    '@/lib/auth/super-admin'
  );
  return {
    ...actual,
    requireSuperAdmin: mocks.requireSuperAdmin,
  };
});

import { DELETE, GET, POST } from './route';

const SA_UUID = '11111111-1111-4111-8111-111111111111';
const TARGET_UUID = '22222222-2222-4222-8222-222222222222';

describe('/api/super-admin/admins', () => {
  const origEnvEmails = process.env.SUPER_ADMIN_EMAILS;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPER_ADMIN_EMAILS = 'bootstrap@propflow.io';
  });

  afterEach(() => {
    process.env.SUPER_ADMIN_EMAILS = origEnvEmails;
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await GET();
    expect(res.status).toBe(403);
  });

  it('lists DB platform_admins and read-only env bootstrap admins', async () => {
    process.env.SUPER_ADMIN_EMAILS = 'ops@propflow.io,bootstrap@propflow.io';
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: SA_UUID,
      email: 'ops@propflow.io',
      admin: {
        from: () => ({
          select: () => ({
            order: () =>
              Promise.resolve({
                data: [
                  {
                    user_id: SA_UUID,
                    email: 'ops@propflow.io',
                    note: 'Primary SRE',
                    created_at: '2026-12-01T00:00:00Z',
                  },
                ],
                error: null,
              }),
          }),
        }),
      },
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.db_count).toBe(1);
    expect(json.env_count).toBe(1);
    expect(json.admins).toHaveLength(2);
    expect(json.admins[0]).toMatchObject({
      email: 'ops@propflow.io',
      source: 'db',
      removable: true,
      also_in_env: true,
    });
    expect(json.admins[1]).toMatchObject({
      email: 'bootstrap@propflow.io',
      source: 'env',
      removable: false,
    });
  });

  it('promotes an existing auth.users email into platform_admins', async () => {
    mocks.upsertMock.mockReturnValue({
      select: () => ({
        single: () =>
          Promise.resolve({
            data: {
              user_id: TARGET_UUID,
              email: 'newops@propflow.io',
              note: 'Support Lead',
              created_at: '2026-12-06T00:00:00Z',
            },
            error: null,
          }),
      }),
    });

    mocks.requireSuperAdmin.mockResolvedValue({
      userId: SA_UUID,
      email: 'ops@propflow.io',
      admin: {
        auth: {
          admin: {
            listUsers: () =>
              Promise.resolve({
                data: {
                  users: [
                    {
                      id: TARGET_UUID,
                      email: 'newops@propflow.io',
                      email_confirmed_at: '2026-12-01T00:00:00Z',
                    },
                  ],
                },
                error: null,
              }),
          },
        },
        from: (table: string) => {
          if (table === 'super_admin_audit_logs') {
            return { insert: () => Promise.resolve({ error: null }) };
          }
          return { upsert: mocks.upsertMock };
        },
      },
    });

    const res = await POST(
      new Request('http://localhost/api/super-admin/admins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'newops@propflow.io',
          note: 'Support Lead',
        }),
      })
    );
    expect(res.status).toBe(201);
    expect(mocks.upsertMock).toHaveBeenCalledWith(
      {
        user_id: TARGET_UUID,
        email: 'newops@propflow.io',
        note: 'Support Lead',
      },
      { onConflict: 'user_id' }
    );
  });

  it('rejects unconfirmed auth.users accounts when promoting to platform admin', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: SA_UUID,
      email: 'ops@propflow.io',
      admin: {
        auth: {
          admin: {
            listUsers: () =>
              Promise.resolve({
                data: {
                  users: [
                    {
                      id: TARGET_UUID,
                      email: 'unverified@propflow.io',
                      email_confirmed_at: null,
                    },
                  ],
                },
                error: null,
              }),
          },
        },
        from: () => ({ upsert: mocks.upsertMock }),
      },
    });

    const res = await POST(
      new Request('http://localhost/api/super-admin/admins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'unverified@propflow.io' }),
      })
    );
    expect(res.status).toBe(400);
    expect(mocks.upsertMock).not.toHaveBeenCalled();
  });

  it('prevents self-removal if no other admin exists (DB or env)', async () => {
    delete process.env.SUPER_ADMIN_EMAILS;

    mocks.requireSuperAdmin.mockResolvedValue({
      userId: SA_UUID,
      email: 'ops@propflow.io',
      admin: {
        from: () => ({
          select: () =>
            Promise.resolve({
              data: [{ user_id: SA_UUID, email: 'ops@propflow.io' }],
              error: null,
            }),
        }),
      },
    });

    const res = await DELETE(
      new Request('http://localhost/api/super-admin/admins', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: SA_UUID }),
      })
    );
    expect(res.status).toBe(400);
  });

  it('deletes a DB platform admin when safe', async () => {
    mocks.deleteEqMock.mockResolvedValue({ error: null });
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: SA_UUID,
      email: 'ops@propflow.io',
      admin: {
        from: (table: string) => {
          if (table === 'super_admin_audit_logs') {
            return { insert: () => Promise.resolve({ error: null }) };
          }
          return {
            select: () =>
              Promise.resolve({
                data: [
                  { user_id: SA_UUID, email: 'ops@propflow.io' },
                  { user_id: TARGET_UUID, email: 'other@propflow.io' },
                ],
                error: null,
              }),
            delete: () => ({ eq: mocks.deleteEqMock }),
          };
        },
      },
    });

    const res = await DELETE(
      new Request(
        `http://localhost/api/super-admin/admins?userId=${TARGET_UUID}`,
        { method: 'DELETE' }
      )
    );
    expect(res.status).toBe(200);
    expect(mocks.deleteEqMock).toHaveBeenCalledWith('user_id', TARGET_UUID);
  });
});
