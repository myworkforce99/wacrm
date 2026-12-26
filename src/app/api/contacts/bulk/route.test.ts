import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError, UnauthorizedError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  insertedConvs: [] as Array<Record<string, unknown>>,
  insertedHistory: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

const { POST } = await import('./route');

describe('POST /api/contacts/bulk', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.insertedConvs = [];
    mocks.insertedHistory = [];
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
});
