import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  checkRateLimit: vi.fn(),
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

vi.mock('@/lib/rate-limit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/rate-limit')>();
  return {
    ...actual,
    checkRateLimit: mocks.checkRateLimit,
  };
});

describe('POST /api/whatsapp/broadcast plan gating', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockReturnValue({ success: true });
  });

  it('rejects starter plan with 403 plan_upgrade_required', async () => {
    mocks.requireRole.mockResolvedValue({
      userId: 'user-1',
      accountId: 'acc-1',
      role: 'admin',
      account: { plan_tier: 'starter', subscription_status: 'active' },
    });

    const res = await POST(
      new Request('http://localhost/api/whatsapp/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template_name: 'promo',
          phone_numbers: ['+919876543210'],
        }),
      })
    );

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({
      code: 'plan_upgrade_required',
    });
  });

  it('rejects expired trial with 402 trial_expired', async () => {
    mocks.requireRole.mockResolvedValue({
      userId: 'user-1',
      accountId: 'acc-1',
      role: 'owner',
      account: {
        plan_tier: 'growth',
        subscription_status: 'trialing',
        current_period_end: '2020-01-01T00:00:00Z',
      },
    });

    const res = await POST(
      new Request('http://localhost/api/whatsapp/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template_name: 'promo',
          phone_numbers: ['+919876543210'],
        }),
      })
    );

    expect(res.status).toBe(402);
    await expect(res.json()).resolves.toMatchObject({
      code: 'trial_expired',
    });
  });

  it('rejects growth broadcast exceeding 500 recipients with 403 broadcast_limit_exceeded', async () => {
    mocks.requireRole.mockResolvedValue({
      userId: 'user-1',
      accountId: 'acc-1',
      role: 'admin',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    const phoneNumbers = Array.from(
      { length: 501 },
      (_, i) => `+91987654${String(i).padStart(4, '0')}`
    );

    const res = await POST(
      new Request('http://localhost/api/whatsapp/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template_name: 'promo',
          phone_numbers: phoneNumbers,
        }),
      })
    );

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({
      code: 'broadcast_limit_exceeded',
      limit: 500,
    });
  });
});
