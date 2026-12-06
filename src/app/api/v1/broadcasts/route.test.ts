import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireApiKey: vi.fn(),
  isPlatformServiceEnabled: vi.fn(),
}));

vi.mock('@/lib/auth/api-context', () => ({
  requireApiKey: mocks.requireApiKey,
}));

vi.mock('@/lib/platform/status', () => ({
  isPlatformServiceEnabled: mocks.isPlatformServiceEnabled,
}));

const { POST } = await import('./route');

describe('POST /api/v1/broadcasts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 503 service_paused_by_operator when broadcasts_enabled kill-switch is off', async () => {
    mocks.requireApiKey.mockResolvedValue({
      accountId: 'acc-1',
      supabase: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  plan_tier: 'pro',
                  subscription_status: 'active',
                  current_period_end: null,
                },
              }),
            }),
          }),
        }),
      },
    });
    mocks.isPlatformServiceEnabled.mockResolvedValue(false);

    const res = await POST(
      new Request('http://localhost/api/v1/broadcasts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template_name: 'promo_july',
          recipients: [{ to: '+919876543210' }],
        }),
      })
    );

    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      error: { code: 'service_paused_by_operator' },
    });
  });
});
