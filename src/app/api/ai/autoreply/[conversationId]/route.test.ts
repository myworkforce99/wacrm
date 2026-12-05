import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  checkRateLimit: vi.fn(),
  maybeSingle: vi.fn(),
  updateEq: vi.fn(),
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

describe('POST /api/ai/autoreply/[conversationId] plan gating', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockReturnValue({ success: true });
    mocks.maybeSingle.mockResolvedValue({
      data: { id: 'conv-1' },
      error: null,
    });
    mocks.updateEq.mockResolvedValue({ error: null });
  });

  const makeSupabase = () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: mocks.maybeSingle,
          }),
        }),
      }),
      update: () => ({
        eq: () => ({
          eq: mocks.updateEq,
        }),
      }),
    }),
  });

  it('rejects starter plan with 403 plan_upgrade_required', async () => {
    mocks.requireRole.mockResolvedValue({
      userId: 'user-1',
      accountId: 'acc-1',
      role: 'agent',
      supabase: makeSupabase(),
      account: { plan_tier: 'starter', subscription_status: 'active' },
    });

    const res = await POST(
      new Request('http://localhost/api/ai/autoreply/conv-1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paused: false }),
      }),
      { params: Promise.resolve({ conversationId: 'conv-1' }) }
    );

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({
      code: 'plan_upgrade_required',
    });
  });

  it('allows growth plan agents to toggle auto-reply', async () => {
    mocks.requireRole.mockResolvedValue({
      userId: 'user-1',
      accountId: 'acc-1',
      role: 'agent',
      supabase: makeSupabase(),
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    const res = await POST(
      new Request('http://localhost/api/ai/autoreply/conv-1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paused: false }),
      }),
      { params: Promise.resolve({ conversationId: 'conv-1' }) }
    );

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      success: true,
      paused: false,
    });
  });
});
