import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError, UnauthorizedError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  requireRole: vi.fn(),
  automationRow: null as Record<string, unknown> | null,
  eqFilters: [] as Array<[string, unknown]>,
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    getCurrentAccount: mocks.getCurrentAccount,
    requireRole: mocks.requireRole,
  };
});

vi.mock('@/lib/automations/steps-tree', () => ({
  loadStepsTree: async () => [],
  replaceSteps: async () => null,
}));

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({
    from: () => ({
      select: () => ({
        eq: (col: string, val: unknown) => {
          mocks.eqFilters.push([col, val]);
          return {
            eq: (col2: string, val2: unknown) => {
              mocks.eqFilters.push([col2, val2]);
              return {
                maybeSingle: async () => ({
                  data: mocks.automationRow,
                  error: null,
                }),
              };
            },
          };
        },
      }),
      update: () => ({
        eq: (col: string, val: unknown) => {
          mocks.eqFilters.push([col, val]);
          return {
            eq: async (col2: string, val2: unknown) => {
              mocks.eqFilters.push([col2, val2]);
              return { error: null };
            },
          };
        },
      }),
      delete: () => ({
        eq: (col: string, val: unknown) => {
          mocks.eqFilters.push([col, val]);
          return {
            eq: (col2: string, val2: unknown) => {
              mocks.eqFilters.push([col2, val2]);
              return {
                select: () => ({
                  maybeSingle: async () => ({
                    data: mocks.automationRow ? { id: 'auto-1' } : null,
                    error: null,
                  }),
                }),
              };
            },
          };
        },
      }),
    }),
  }),
}));

const { GET, PATCH, DELETE } = await import('./route');

describe('/api/automations/[id] workspace scoping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.eqFilters = [];
    mocks.automationRow = {
      id: 'auto-1',
      account_id: 'acc-1',
      user_id: 'teammate-user',
      name: 'Preset Followup',
      is_active: false,
      trigger_type: 'new_contact_created',
      trigger_config: {},
    };
  });

  it('GET scopes by account_id so teammates can read preset/workspace automations', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      accountId: 'acc-1',
      userId: 'current-user',
      role: 'admin',
    });

    const res = await GET(
      new Request('http://localhost/api/automations/auto-1'),
      {
        params: Promise.resolve({ id: 'auto-1' }),
      }
    );

    expect(res.status).toBe(200);
    expect(mocks.eqFilters).toContainEqual(['account_id', 'acc-1']);
    expect(mocks.eqFilters).not.toContainEqual(['user_id', 'current-user']);
  });

  it('PATCH maps UnauthorizedError to 401 and scopes update by account_id', async () => {
    mocks.requireRole.mockRejectedValueOnce(new UnauthorizedError());
    const unauth = await PATCH(
      new Request('http://localhost/api/automations/auto-1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Updated' }),
      }),
      { params: Promise.resolve({ id: 'auto-1' }) }
    );
    expect(unauth.status).toBe(401);

    mocks.requireRole.mockResolvedValue({
      accountId: 'acc-1',
      userId: 'current-user',
      role: 'admin',
    });
    const ok = await PATCH(
      new Request('http://localhost/api/automations/auto-1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Updated' }),
      }),
      { params: Promise.resolve({ id: 'auto-1' }) }
    );
    expect(mocks.requireRole).toHaveBeenCalledWith('admin');
    expect(ok.status).toBe(200);
    expect(mocks.eqFilters).toContainEqual(['account_id', 'acc-1']);
  });

  it('DELETE maps ForbiddenError to 403 and returns 404 if not in caller workspace', async () => {
    mocks.requireRole.mockRejectedValueOnce(new ForbiddenError());
    const forbidden = await DELETE(
      new Request('http://localhost/api/automations/auto-1', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'auto-1' }) }
    );
    expect(forbidden.status).toBe(403);

    mocks.automationRow = null;
    mocks.requireRole.mockResolvedValue({
      accountId: 'acc-other',
      userId: 'current-user',
      role: 'admin',
    });
    const notFound = await DELETE(
      new Request('http://localhost/api/automations/auto-1', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'auto-1' }) }
    );
    expect(notFound.status).toBe(404);
  });
});
