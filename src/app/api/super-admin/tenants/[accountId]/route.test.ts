import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PATCH } from './route';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  updateEq: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

describe('PATCH /api/super-admin/tenants/[accountId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admin users with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(
      new ForbiddenError('Super admin access required')
    );

    const req = new Request('http://localhost/api/super-admin/tenants/acc-1', {
      method: 'PATCH',
      body: JSON.stringify({ plan_tier: 'pro' }),
    });
    const res = await PATCH(req, {
      params: Promise.resolve({ accountId: 'acc-1' }),
    });
    expect(res.status).toBe(403);
  });

  it('updates plan_tier, seat_limit, and ai_monthly_token_limit', async () => {
    const updatedRow = {
      id: 'acc-1',
      name: 'Skyline Realty',
      subscription_status: 'active',
      plan_tier: 'pro',
      seat_limit: 25,
      current_period_end: null,
      ai_monthly_token_limit: 500000,
    };

    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'super-1',
      email: 'ops@propflow.io',
      admin: {
        from: () => ({
          update: (payload: unknown) => {
            mocks.updateEq(payload);
            return {
              eq: () => ({
                select: () => ({
                  maybeSingle: () =>
                    Promise.resolve({ data: updatedRow, error: null }),
                }),
              }),
            };
          },
        }),
      },
    });

    const req = new Request('http://localhost/api/super-admin/tenants/acc-1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription_status: 'active',
        plan_tier: 'pro',
        seat_limit: 25,
        ai_monthly_token_limit: 500000,
      }),
    });
    const res = await PATCH(req, {
      params: Promise.resolve({ accountId: 'acc-1' }),
    });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ tenant: updatedRow });
    expect(mocks.updateEq).toHaveBeenCalledWith({
      subscription_status: 'active',
      plan_tier: 'pro',
      seat_limit: 25,
      ai_monthly_token_limit: 500000,
    });
  });
});
