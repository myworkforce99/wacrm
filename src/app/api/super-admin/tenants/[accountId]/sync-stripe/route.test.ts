import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  retrieveSubscription: vi.fn(),
  updateAccount: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

vi.mock('stripe', () => ({
  default: class StripeMock {
    subscriptions = {
      retrieve: mocks.retrieveSubscription,
    };
  },
}));

import { POST } from './route';

describe('POST /api/super-admin/tenants/[accountId]/sync-stripe', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = {
      ...originalEnv,
      STRIPE_SECRET_KEY: 'sk_test_123',
      STRIPE_PRO_PRICE_ID: 'price_pro_live',
    };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValueOnce(new ForbiddenError());
    const res = await POST(
      new Request(
        'http://localhost/api/super-admin/tenants/acc-1/sync-stripe',
        {
          method: 'POST',
        }
      ),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );
    expect(res.status).toBe(403);
  });

  it('returns 400 when workspace has no stripe_subscription_id', async () => {
    mocks.requireSuperAdmin.mockResolvedValueOnce({
      userId: 'sa-1',
      email: 'ops@example.com',
      admin: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: {
                    id: 'acc-1',
                    name: 'No Stripe',
                    stripe_subscription_id: null,
                    stripe_customer_id: null,
                  },
                  error: null,
                }),
            }),
          }),
        }),
      },
    });

    const res = await POST(
      new Request(
        'http://localhost/api/super-admin/tenants/acc-1/sync-stripe',
        {
          method: 'POST',
        }
      ),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );
    expect(res.status).toBe(400);
  });

  it('syncs subscription_status, plan_tier, seat_limit, and current_period_end from Stripe', async () => {
    const updatedTenant = {
      id: 'acc-1',
      name: 'Skyline Realty',
      subscription_status: 'active',
      plan_tier: 'pro',
      seat_limit: 25,
      current_period_end: new Date(1800000000 * 1000).toISOString(),
      stripe_customer_id: 'cus_1',
      stripe_subscription_id: 'sub_1',
      ai_monthly_token_limit: null,
    };

    mocks.retrieveSubscription.mockResolvedValueOnce({
      id: 'sub_1',
      status: 'active',
      metadata: {},
      items: {
        data: [
          {
            current_period_end: 1800000000,
            price: { id: 'price_pro_live' },
          },
        ],
      },
    });

    mocks.requireSuperAdmin.mockResolvedValueOnce({
      userId: 'sa-1',
      email: 'ops@example.com',
      admin: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: {
                    id: 'acc-1',
                    name: 'Skyline Realty',
                    stripe_subscription_id: 'sub_1',
                    stripe_customer_id: 'cus_1',
                  },
                  error: null,
                }),
            }),
          }),
          update: (payload: Record<string, unknown>) => {
            mocks.updateAccount(payload);
            return {
              eq: () => ({
                select: () => ({
                  maybeSingle: () =>
                    Promise.resolve({ data: updatedTenant, error: null }),
                }),
              }),
            };
          },
        }),
      },
    });

    const res = await POST(
      new Request(
        'http://localhost/api/super-admin/tenants/acc-1/sync-stripe',
        {
          method: 'POST',
        }
      ),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );

    expect(res.status).toBe(200);
    expect(mocks.retrieveSubscription).toHaveBeenCalledWith('sub_1', {
      expand: ['items.data'],
    });
    expect(mocks.updateAccount).toHaveBeenCalledWith({
      subscription_status: 'active',
      plan_tier: 'pro',
      seat_limit: 25,
      current_period_end: new Date(1800000000 * 1000).toISOString(),
    });
    const json = await res.json();
    expect(json.tenant).toEqual(updatedTenant);
    expect(json.stripe_status).toBe('active');
  });
});
