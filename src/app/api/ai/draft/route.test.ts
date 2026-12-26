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

describe('POST /api/ai/draft subscription gating', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockReturnValue({ success: true });
  });

  it('rejects expired trial with 402 trial_expired', async () => {
    mocks.requireRole.mockResolvedValue({
      userId: 'user-1',
      accountId: 'acc-1',
      role: 'agent',
      account: {
        plan_tier: 'starter',
        subscription_status: 'trialing',
        current_period_end: '2020-01-01T00:00:00Z',
      },
    });

    const res = await POST(
      new Request('http://localhost/api/ai/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversation_id: 'conv-1' }),
      })
    );

    expect(res.status).toBe(402);
    await expect(res.json()).resolves.toMatchObject({
      code: 'trial_expired',
    });
  });
});
