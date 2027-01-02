import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  eqFilters: [] as Array<[string, unknown]>,
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      if (table === 'automations') {
        return {
          select: () => ({
            eq: (col: string, val: unknown) => {
              mocks.eqFilters.push([col, val]);
              return {
                eq: (col2: string, val2: unknown) => {
                  mocks.eqFilters.push([col2, val2]);
                  return {
                    maybeSingle: async () => ({
                      data: {
                        id: 'auto-1',
                        account_id: 'acc-1',
                        user_id: 'teammate-user',
                        name: 'Site Visit Reminder',
                        description: 'desc',
                        trigger_type: 'site_visit_scheduled',
                        trigger_config: {},
                      },
                      error: null,
                    }),
                  };
                },
              };
            },
          }),
          insert: (payload: Record<string, unknown>) => ({
            select: () => ({
              single: async () => ({
                data: { id: 'auto-copy', ...payload },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            order: async () => ({ data: [], error: null }),
          }),
        }),
      };
    },
  }),
}));

const { POST } = await import('./route');

describe('POST /api/automations/[id]/duplicate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.eqFilters = [];
  });

  it('duplicates a teammate/workspace automation scoped by account_id', async () => {
    mocks.requireRole.mockResolvedValue({
      accountId: 'acc-1',
      userId: 'current-user',
      role: 'admin',
    });

    const res = await POST(
      new Request('http://localhost/api/automations/auto-1/duplicate', {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: 'auto-1' }) }
    );

    expect(mocks.requireRole).toHaveBeenCalledWith('admin');
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.automation.name).toBe('Site Visit Reminder (Copy)');
    expect(json.automation.user_id).toBe('current-user');
    expect(mocks.eqFilters).toContainEqual(['account_id', 'acc-1']);
    expect(mocks.eqFilters).not.toContainEqual(['user_id', 'current-user']);
  });

  it('returns 403 when non-admin calls duplicate', async () => {
    mocks.requireRole.mockRejectedValueOnce(new ForbiddenError());

    const res = await POST(
      new Request('http://localhost/api/automations/auto-1/duplicate', {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: 'auto-1' }) }
    );

    expect(mocks.requireRole).toHaveBeenCalledWith('admin');
    expect(res.status).toBe(403);
  });
});
