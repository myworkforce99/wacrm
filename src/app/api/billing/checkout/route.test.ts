import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  getLiveStripePriceIdForTier: vi.fn(),
  sessionsCreate: vi.fn(),
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

vi.mock('@/lib/billing/catalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/billing/catalog')>();
  return {
    ...actual,
    getLiveStripePriceIdForTier: mocks.getLiveStripePriceIdForTier,
  };
});

vi.mock('stripe', () => ({
  default: class MockStripe {
    checkout = {
      sessions: {
        create: mocks.sessionsCreate,
      },
    };
  },
}));

describe('POST /api/billing/checkout', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.STRIPE_SECRET_KEY;
  });

  it('fails closed with 500 when STRIPE_SECRET_KEY is missing', async () => {
    mocks.requireRole.mockResolvedValue({
      accountId: 'acc-1',
      userId: 'user-1',
      role: 'owner',
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await POST(
      new Request('http://localhost/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan_tier: 'growth' }),
      })
    );

    expect(res.status).toBe(500);
    expect(errorSpy).toHaveBeenCalled();
  });

  it('omits payment_method_types by default so Stripe Dynamic Payment Methods support INR/global cards, UPI, and wallets', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    delete process.env.STRIPE_PAYMENT_METHOD_TYPES;
    mocks.requireRole.mockResolvedValue({
      accountId: 'acc-1',
      userId: 'user-1',
      role: 'owner',
    });
    mocks.getLiveStripePriceIdForTier.mockResolvedValue('price_growth_inr');
    mocks.sessionsCreate.mockResolvedValue({
      url: 'https://checkout.stripe.com/pay/cs_123',
    });

    const res = await POST(
      new Request('http://localhost/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan_tier: 'growth' }),
      })
    );

    expect(res.status).toBe(200);
    const params = mocks.sessionsCreate.mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
    expect(params).not.toHaveProperty('payment_method_types');
    expect(params).toMatchObject({
      mode: 'subscription',
      line_items: [{ price: 'price_growth_inr', quantity: 1 }],
      client_reference_id: 'acc-1',
    });
  });

  it('forwards explicit STRIPE_PAYMENT_METHOD_TYPES override when configured', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    process.env.STRIPE_PAYMENT_METHOD_TYPES = 'card, link';
    mocks.requireRole.mockResolvedValue({
      accountId: 'acc-1',
      userId: 'user-1',
      role: 'owner',
    });
    mocks.getLiveStripePriceIdForTier.mockResolvedValue('price_pro_inr');
    mocks.sessionsCreate.mockResolvedValue({
      url: 'https://checkout.stripe.com/pay/cs_456',
    });

    const res = await POST(
      new Request('http://localhost/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan_tier: 'pro' }),
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.sessionsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        payment_method_types: ['card', 'link'],
      })
    );
  });
});
