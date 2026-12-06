import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  isPlatformServiceEnabled: vi.fn(),
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

vi.mock('@/lib/platform/status', () => ({
  isPlatformServiceEnabled: mocks.isPlatformServiceEnabled,
}));

const { POST } = await import('./route');

describe('POST /api/whatsapp/broadcast/[id]/resume', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 503 service_paused_by_operator when broadcasts_enabled kill-switch is off', async () => {
    mocks.requireRole.mockResolvedValue({
      supabase: {},
      accountId: 'acc-1',
      userId: 'user-1',
      account: {
        plan_tier: 'growth',
        subscription_status: 'active',
      },
    });
    mocks.isPlatformServiceEnabled.mockResolvedValue(false);

    const res = await POST(
      new Request('http://localhost/api/whatsapp/broadcast/b-1/resume', {
        method: 'POST',
        body: JSON.stringify({ scope: 'pending' }),
      }),
      { params: Promise.resolve({ id: 'b-1' }) }
    );

    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      code: 'service_paused_by_operator',
    });
  });
});
