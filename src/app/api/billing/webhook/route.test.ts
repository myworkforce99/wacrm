import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  constructEvent: vi.fn(),
  retrieveSubscription: vi.fn(),
  updateEq: vi.fn(),
  update: vi.fn(),
}));

vi.mock('stripe', () => {
  return {
    default: class StripeMock {
      webhooks = {
        constructEvent: mocks.constructEvent,
      };
      subscriptions = {
        retrieve: mocks.retrieveSubscription,
      };
    },
  };
});

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({
    from: () => ({
      update: (payload: Record<string, unknown>) => {
        mocks.update(payload);
        return {
          eq: (...args: unknown[]) => {
            mocks.updateEq(...args);
            return Promise.resolve({ error: null });
          },
        };
      },
    }),
  }),
}));

import { POST } from './route';

describe('POST /api/billing/webhook', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
  });

  it('fails closed with 500 when STRIPE_SECRET_KEY is missing', async () => {
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await POST(
      new Request('http://localhost/api/billing/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 't=1,v1=abc' },
        body: '{}',
      })
    );

    expect(res.status).toBe(500);
    expect(errorSpy).toHaveBeenCalled();
  });

  it('fails closed with 500 when STRIPE_WEBHOOK_SECRET is missing', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await POST(
      new Request('http://localhost/api/billing/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 't=1,v1=abc' },
        body: '{}',
      })
    );

    expect(res.status).toBe(500);
    expect(errorSpy).toHaveBeenCalled();
  });

  it('updates both plan_tier and seat_limit on checkout.session.completed', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';

    mocks.constructEvent.mockReturnValue({
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_123',
          client_reference_id: 'acc-growth',
          customer: 'cus_123',
          subscription: 'sub_123',
          metadata: { plan_tier: 'growth' },
        },
      },
    });
    mocks.retrieveSubscription.mockResolvedValue({
      id: 'sub_123',
      status: 'active',
      items: {
        data: [{ current_period_end: 1800000000, price: { id: 'price_g' } }],
      },
    });

    const res = await POST(
      new Request('http://localhost/api/billing/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 't=1,v1=valid' },
        body: '{"id":"evt_1"}',
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        subscription_status: 'active',
        plan_tier: 'growth',
        seat_limit: 10,
        stripe_customer_id: 'cus_123',
        stripe_subscription_id: 'sub_123',
      })
    );
    expect(mocks.updateEq).toHaveBeenCalledWith('id', 'acc-growth');
  });

  it('syncs plan_tier and seat_limit from price ID on customer.subscription.updated', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
    process.env.STRIPE_PRO_PRICE_ID = 'price_pro_999';

    mocks.constructEvent.mockReturnValue({
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_456',
          status: 'active',
          metadata: {},
          items: {
            data: [
              {
                current_period_end: 1800000000,
                price: { id: 'price_pro_999' },
              },
            ],
          },
        },
      },
    });

    const res = await POST(
      new Request('http://localhost/api/billing/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 't=1,v1=valid' },
        body: '{"id":"evt_2"}',
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        subscription_status: 'active',
        plan_tier: 'pro',
        seat_limit: 25,
      })
    );
    expect(mocks.updateEq).toHaveBeenCalledWith(
      'stripe_subscription_id',
      'sub_456'
    );
  });
});
