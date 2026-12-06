import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  upsertProfile: vi.fn(),
  updateInvite: vi.fn(),
  deleteAccountEq: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

import { POST } from './route';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const ACCOUNT_ID = '22222222-2222-4222-8222-222222222222';
const INVITE_ID = '33333333-3333-4333-8333-333333333333';

describe('POST /api/super-admin/support/users/rescue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.deleteAccountEq.mockResolvedValue({ error: null });
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await POST(
      new Request('http://localhost/api/super-admin/support/users/rescue', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create_personal_workspace',
          user_id: USER_ID,
        }),
      })
    );
    expect(res.status).toBe(403);
  });

  it('creates a personal workspace and coerces null full_name metadata to empty string', async () => {
    mocks.upsertProfile.mockResolvedValue({ error: null });

    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        auth: {
          admin: {
            getUserById: () =>
              Promise.resolve({
                data: {
                  user: {
                    id: USER_ID,
                    email: 'orphan@example.com',
                    user_metadata: {},
                  },
                },
                error: null,
              }),
          },
        },
        from: (table: string) => {
          if (table === 'profiles') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: () =>
                    Promise.resolve({ data: null, error: null }),
                }),
              }),
              upsert: mocks.upsertProfile,
            };
          }
          if (table === 'accounts') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: () =>
                    Promise.resolve({ data: null, error: null }),
                }),
              }),
              insert: () => ({
                select: () => ({
                  single: () =>
                    Promise.resolve({
                      data: { id: ACCOUNT_ID, name: 'orphan@example.com' },
                      error: null,
                    }),
                }),
              }),
              delete: () => ({
                eq: mocks.deleteAccountEq,
              }),
            };
          }
          return { insert: () => Promise.resolve({ error: null }) };
        },
      },
    });

    const res = await POST(
      new Request('http://localhost/api/super-admin/support/users/rescue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_personal_workspace',
          user_id: USER_ID,
        }),
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.upsertProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: USER_ID,
        account_id: ACCOUNT_ID,
        account_role: 'owner',
        email: 'orphan@example.com',
        full_name: '',
      }),
      { onConflict: 'user_id' }
    );
  });

  it('rolls back newly created accounts row when profiles upsert fails', async () => {
    mocks.upsertProfile.mockResolvedValue({
      error: { message: 'constraint failed' },
    });

    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        auth: {
          admin: {
            getUserById: () =>
              Promise.resolve({
                data: {
                  user: {
                    id: USER_ID,
                    email: 'orphan@example.com',
                    user_metadata: { full_name: 'Orphan User' },
                  },
                },
                error: null,
              }),
          },
        },
        from: (table: string) => {
          if (table === 'profiles') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: () =>
                    Promise.resolve({ data: null, error: null }),
                }),
              }),
              upsert: mocks.upsertProfile,
            };
          }
          if (table === 'accounts') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: () =>
                    Promise.resolve({ data: null, error: null }),
                }),
              }),
              insert: () => ({
                select: () => ({
                  single: () =>
                    Promise.resolve({
                      data: { id: ACCOUNT_ID, name: 'Orphan User' },
                      error: null,
                    }),
                }),
              }),
              delete: () => ({
                eq: mocks.deleteAccountEq,
              }),
            };
          }
          return { insert: () => Promise.resolve({ error: null }) };
        },
      },
    });

    const res = await POST(
      new Request('http://localhost/api/super-admin/support/users/rescue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_personal_workspace',
          user_id: USER_ID,
        }),
      })
    );

    expect(res.status).toBe(500);
    expect(mocks.deleteAccountEq).toHaveBeenCalledWith('id', ACCOUNT_ID);
  });

  it('refuses attach_to_workspace with 409 when user is already linked to a workspace', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        auth: {
          admin: {
            getUserById: () =>
              Promise.resolve({
                data: {
                  user: {
                    id: USER_ID,
                    email: 'linked@example.com',
                    user_metadata: { full_name: 'Linked User' },
                  },
                },
                error: null,
              }),
          },
        },
        from: (table: string) => {
          if (table === 'accounts') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: () =>
                    Promise.resolve({
                      data: {
                        id: ACCOUNT_ID,
                        name: 'Target WS',
                        seat_limit: 5,
                      },
                      error: null,
                    }),
                }),
              }),
            };
          }
          if (table === 'profiles') {
            return {
              select: (_cols: string, opts?: { head?: boolean }) => ({
                eq: () =>
                  opts?.head
                    ? Promise.resolve({ count: 1, error: null })
                    : {
                        maybeSingle: () =>
                          Promise.resolve({
                            data: {
                              id: 'prof-1',
                              account_id: 'other-acc',
                              account_role: 'agent',
                              full_name: 'Linked User',
                              email: 'linked@example.com',
                            },
                            error: null,
                          }),
                      },
              }),
              upsert: mocks.upsertProfile,
            };
          }
          return { insert: () => Promise.resolve({ error: null }) };
        },
      },
    });

    const res = await POST(
      new Request('http://localhost/api/super-admin/support/users/rescue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'attach_to_workspace',
          user_id: USER_ID,
          account_id: ACCOUNT_ID,
          account_role: 'agent',
        }),
      })
    );

    expect(res.status).toBe(409);
    expect(mocks.upsertProfile).not.toHaveBeenCalled();
  });

  it('re-issues an invitation with a fresh hashed token and join URL', async () => {
    mocks.updateInvite.mockReturnValue({
      eq: () => Promise.resolve({ error: null }),
    });

    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        from: (table: string) => {
          if (table === 'account_invitations') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: () =>
                    Promise.resolve({
                      data: {
                        id: INVITE_ID,
                        account_id: ACCOUNT_ID,
                        role: 'agent',
                        label: 'Sales',
                        accepted_at: null,
                      },
                      error: null,
                    }),
                }),
              }),
              update: mocks.updateInvite,
            };
          }
          return { insert: () => Promise.resolve({ error: null }) };
        },
      },
    });

    const res = await POST(
      new Request('http://localhost/api/super-admin/support/users/rescue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reissue_invite',
          invitation_id: INVITE_ID,
          expires_in_days: 7,
        }),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.invite_url).toContain('/join/');
    expect(mocks.updateInvite).toHaveBeenCalledWith(
      expect.objectContaining({
        token_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
      })
    );
  });
});
