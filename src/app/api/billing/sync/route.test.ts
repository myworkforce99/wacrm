import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';
import { SUB_CHECK_COOKIE_NAME } from '@/lib/billing/sub-cookie';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  checkoutRetrieve: vi.fn(),
  subscriptionRetrieve: vi.fn(),
  subscriptionList: vi.fn(),
  updateEq: vi.fn(),
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

const stripeMock = () => ({
  checkout: { sessions: { retrieve: mocks.checkoutRetrieve } },
  subscriptions: {
    retrieve: mocks.subscriptionRetrieve,
    list: mocks.subscriptionList,
  },
});

vi.mock('@/lib/billing/stripe', () => ({
  BillingConfigError: class BillingConfigError extends Error {},
  getStripeClient: stripeMock,
  getStripeClientAsync: async () => stripeMock(),
}));

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({
    from: () => ({
      update: () => ({
        eq: mocks.updateEq,
      }),
    }),
  }),
}));

const { POST } = await import('./route');

describe('POST /api/billing/sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    mocks.updateEq.mockResolvedValue({ error: null });
  });

  it('rejects non-owners with 403', async () => {
    mocks.requireRole.mockRejectedValue(
      new ForbiddenError("This action requires the 'owner' role or higher")
    );
    const res = await POST(
      new Request('https://app.test/api/billing/sync', { method: 'POST' })
    );
    expect(res.status).toBe(403);
  });

  it('syncs active Stripe checkout session and writes signed wacrm_sub_check cookie', async () => {
    mocks.requireRole.mockResolvedValue({
      userId: 'user-1',
      accountId: 'acc-1',
      role: 'owner',
      account: {
        id: 'acc-1',
        subscription_status: 'canceled',
        plan_tier: 'starter',
      },
      supabase: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null }),
            }),
          }),
        }),
      },
    });

    mocks.checkoutRetrieve.mockResolvedValue({
      id: 'cs_test_123',
      client_reference_id: 'acc-1',
      customer: 'cus_123',
      metadata: { plan_tier: 'growth' },
      subscription: {
        id: 'sub_123',
        status: 'active',
        metadata: { plan_tier: 'growth' },
        items: {
          data: [
            {
              price: { id: 'price_unknown' },
              current_period_end: Math.floor(Date.now() / 1000) + 86400 * 30,
            },
          ],
        },
      },
    });

    const res = await POST(
      new Request('https://app.test/api/billing/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: 'cs_test_123' }),
      })
    );

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      synced: true,
      subscription_status: 'active',
      plan_tier: 'growth',
    });
    const cookieHeader = res.headers.get('set-cookie');
    expect(cookieHeader).toContain(SUB_CHECK_COOKIE_NAME);
  });
});
