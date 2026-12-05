import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const requireRoleMock = vi.fn();
const limitMock = vi.fn();
const orderMock = vi.fn(() => ({ limit: limitMock }));
const eqActionMock = vi.fn(() => ({ order: orderMock }));
const eqAccountMock = vi.fn(() => ({
  order: orderMock,
  eq: eqActionMock,
}));
const selectMock = vi.fn(() => ({ eq: eqAccountMock }));

vi.mock('@/lib/auth/account', async () => {
  const actual =
    await vi.importActual<typeof import('@/lib/auth/account')>(
      '@/lib/auth/account'
    );
  return {
    ...actual,
    requireRole: (...args: unknown[]) => requireRoleMock(...args),
  };
});

import { GET } from './route';

describe('GET /api/account/audit-logs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    limitMock.mockResolvedValue({
      data: [{ id: 'log-1', action: 'api_key.created' }],
      error: null,
    });
    requireRoleMock.mockResolvedValue({
      userId: 'u-1',
      accountId: 'acc-1',
      role: 'admin',
      supabase: { from: () => ({ select: selectMock }) },
    });
  });

  it('rejects agents and viewers with 403', async () => {
    requireRoleMock.mockRejectedValueOnce(new ForbiddenError());
    const res = await GET(
      new Request('https://example.com/api/account/audit-logs')
    );
    expect(res.status).toBe(403);
  });

  it('returns workspace-scoped audit logs for admins', async () => {
    const res = await GET(
      new Request('https://example.com/api/account/audit-logs?limit=25')
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { logs: unknown[] };
    expect(json.logs).toHaveLength(1);
    expect(eqAccountMock).toHaveBeenCalledWith('account_id', 'acc-1');
    expect(limitMock).toHaveBeenCalledWith(25);
  });
});
