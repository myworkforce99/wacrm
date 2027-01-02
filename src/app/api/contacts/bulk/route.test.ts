import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError, UnauthorizedError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  addContactTagAndDispatch: vi.fn(),
  resolveRoundRobinAgent: vi.fn(),
  insertedConvs: [] as Array<Record<string, unknown>>,
  insertedHistory: [] as Array<Record<string, unknown>>,
  closedStatusPayload: null as Record<string, unknown> | null,
  closedUpdateOptions: null as Record<string, unknown> | null,
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

vi.mock('@/lib/contacts/tag-events', () => ({
  addContactTagAndDispatch: mocks.addContactTagAndDispatch,
}));

vi.mock('@/lib/routing/round-robin', () => ({
  resolveRoundRobinAgent: mocks.resolveRoundRobinAgent,
}));

const { POST } = await import('./route');

describe('POST /api/contacts/bulk', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.insertedConvs = [];
    mocks.insertedHistory = [];
    mocks.closedStatusPayload = null;
    mocks.closedUpdateOptions = null;
  });

  it('maps UnauthorizedError to 401 and ForbiddenError to 403 (not 500)', async () => {
    mocks.requireRole.mockRejectedValueOnce(new UnauthorizedError());
    const unauth = await POST(
      new Request('http://localhost/api/contacts/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reassign', contact_ids: ['c-1'] }),
      })
    );
    expect(unauth.status).toBe(401);

    mocks.requireRole.mockRejectedValueOnce(new ForbiddenError());
    const forbidden = await POST(
      new Request('http://localhost/api/contacts/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reassign', contact_ids: ['c-1'] }),
      })
    );
    expect(forbidden.status).toBe(403);
  });

  it('creates an open conversation row when reassigning an unthreaded contact', async () => {
    mocks.requireRole.mockResolvedValue({
      accountId: 'acc-1',
      userId: 'admin-1',
      role: 'admin',
      supabase: {
        from: (table: string) => {
          if (table === 'profiles') {
            return {
              select: () => ({
                eq: () => ({
                  eq: () => ({
                    maybeSingle: async () => ({
                      data: { user_id: 'agent-1', account_role: 'agent' },
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'contacts') {
            return {
              select: () => ({
                eq: () => ({
                  in: async () => ({
                    data: [{ id: 'c-unthreaded' }],
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'conversations') {
            return {
              select: () => ({
                eq: () => ({
                  in: async () => ({ data: [], error: null }),
                }),
              }),
              insert: async (row: Record<string, unknown>) => {
                mocks.insertedConvs.push(row);
                return { error: null };
              },
            };
          }
          if (table === 'assignment_history') {
            return {
              select: () => ({
                eq: () => ({
                  eq: () => ({
                    order: () => ({
                      limit: () => ({
                        maybeSingle: async () => ({ data: null }),
                      }),
                    }),
                  }),
                }),
              }),
              insert: async (row: Record<string, unknown>) => {
                mocks.insertedHistory.push(row);
                return { error: null };
              },
            };
          }
          return {};
        },
      },
    });

    const res = await POST(
      new Request('http://localhost/api/contacts/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reassign',
          target_agent_id: 'agent-1',
          contact_ids: ['c-unthreaded'],
        }),
      })
    );

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, updated: 1 });
    expect(mocks.insertedConvs).toEqual([
      {
        account_id: 'acc-1',
        user_id: 'admin-1',
        contact_id: 'c-unthreaded',
        assigned_agent_id: 'agent-1',
        status: 'open',
      },
    ]);
    expect(mocks.insertedHistory[0]).toMatchObject({
      contact_id: 'c-unthreaded',
      to_agent_id: 'agent-1',
      reason: 'bulk_reassign',
    });
  });

  it('closes conversations with valid status "closed" (not "resolved")', async () => {
    mocks.requireRole.mockResolvedValue({
      accountId: 'acc-1',
      userId: 'admin-1',
      role: 'admin',
      supabase: {
        from: (table: string) => {
          if (table === 'contacts') {
            return {
              select: () => ({
                eq: () => ({
                  in: async () => ({ data: [{ id: 'c-1' }], error: null }),
                }),
              }),
            };
          }
          if (table === 'conversations') {
            return {
              update: (
                payload: Record<string, unknown>,
                options?: Record<string, unknown>
              ) => {
                mocks.closedStatusPayload = payload;
                mocks.closedUpdateOptions = options ?? null;
                return {
                  eq: () => ({
                    in: () => ({
                      eq: async () => ({ error: null, count: 1 }),
                    }),
                  }),
                };
              },
            };
          }
          return {};
        },
      },
    });

    const res = await POST(
      new Request('http://localhost/api/contacts/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'close', contact_ids: ['c-1'] }),
      })
    );

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, updated: 1 });
    expect(mocks.closedStatusPayload?.status).toBe('closed');
    expect(mocks.closedUpdateOptions).toEqual({ count: 'exact' });
  });

  it('dispatches addContactTagAndDispatch when bulk tagging contacts', async () => {
    mocks.addContactTagAndDispatch.mockResolvedValue({
      added: true,
      dispatched: true,
    });
    const fakeDb = {
      from: (table: string) => {
        if (table === 'contacts') {
          return {
            select: () => ({
              eq: () => ({
                in: async () => ({ data: [{ id: 'c-1' }], error: null }),
              }),
            }),
          };
        }
        if (table === 'tags') {
          return {
            select: () => ({
              eq: () => ({
                in: async () => ({ data: [{ id: 't-1' }], error: null }),
              }),
            }),
          };
        }
        return {};
      },
    };
    mocks.requireRole.mockResolvedValue({
      accountId: 'acc-1',
      userId: 'admin-1',
      role: 'admin',
      supabase: fakeDb,
    });

    const res = await POST(
      new Request('http://localhost/api/contacts/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'tag',
          contact_ids: ['c-1'],
          tag_ids: ['t-1'],
        }),
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.addContactTagAndDispatch).toHaveBeenCalledWith({
      db: fakeDb,
      accountId: 'acc-1',
      contactId: 'c-1',
      tagId: 't-1',
    });
  });

  it('supports round-robin distribution when round_robin is true', async () => {
    mocks.resolveRoundRobinAgent.mockResolvedValue('agent-2');
    mocks.requireRole.mockResolvedValue({
      accountId: 'acc-1',
      userId: 'admin-1',
      role: 'admin',
      supabase: {
        from: (table: string) => {
          if (table === 'contacts') {
            return {
              select: () => ({
                eq: () => ({
                  in: async () => ({ data: [{ id: 'c-1' }], error: null }),
                }),
              }),
            };
          }
          if (table === 'conversations') {
            return {
              select: () => ({
                eq: () => ({
                  in: async () => ({ data: [], error: null }),
                }),
              }),
              insert: async (row: Record<string, unknown>) => {
                mocks.insertedConvs.push(row);
                return { error: null };
              },
            };
          }
          if (table === 'assignment_history') {
            return {
              select: () => ({
                eq: () => ({
                  eq: () => ({
                    order: () => ({
                      limit: () => ({
                        maybeSingle: async () => ({ data: null }),
                      }),
                    }),
                  }),
                }),
              }),
              insert: async (row: Record<string, unknown>) => {
                mocks.insertedHistory.push(row);
                return { error: null };
              },
            };
          }
          return {};
        },
      },
    });

    const res = await POST(
      new Request('http://localhost/api/contacts/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reassign',
          round_robin: true,
          contact_ids: ['c-1'],
        }),
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.insertedConvs[0].assigned_agent_id).toBe('agent-2');
    expect(mocks.insertedHistory[0].reason).toBe('auto_round_robin');
  });
});
