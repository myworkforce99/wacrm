import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  checkRateLimit: vi.fn(),
  insertSingle: vi.fn(),
}));

vi.mock('@/lib/auth/account', () => ({
  getCurrentAccount: vi.fn(),
  requireRole: mocks.requireRole,
  toErrorResponse: vi.fn(
    (err: unknown) =>
      new Response(
        JSON.stringify({
          error: err instanceof Error ? err.message : 'Internal error',
        }),
        { status: 500 }
      )
  ),
}));

vi.mock('@/lib/rate-limit', () => ({
  RATE_LIMITS: { adminAction: { limit: 30, windowMs: 60_000 } },
  checkRateLimit: mocks.checkRateLimit,
  rateLimitResponse: vi.fn(() => new Response(null, { status: 429 })),
}));

vi.mock('@/lib/api-keys/keys', () => ({
  generateApiKey: () => ({
    plaintext: 'wacrm_live_test123',
    hash: 'hash123',
    prefix: 'wacrm_live_te',
  }),
}));

describe('POST /api/account/api-keys plan gating', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockReturnValue({ success: true });
    mocks.insertSingle.mockResolvedValue({
      data: {
        id: 'key-1',
        name: 'CRM Sync',
        key_prefix: 'wacrm_live_te',
        scopes: ['contacts:read'],
      },
      error: null,
    });
  });

  it.each(['starter', 'growth'] as const)(
    'blocks %s plan with 403 plan_upgrade_required',
    async (planTier) => {
      mocks.requireRole.mockResolvedValue({
        userId: 'user-1',
        accountId: 'acc-1',
        role: 'owner',
        account: { plan_tier: planTier },
      });

      const req = new Request('http://localhost/api/account/api-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Test', scopes: ['contacts:read'] }),
      });

      const res = await POST(req);
      expect(res.status).toBe(403);
      await expect(res.json()).resolves.toMatchObject({
        code: 'plan_upgrade_required',
      });
    }
  );

  it('allows pro plan admins to mint API keys', async () => {
    mocks.requireRole.mockResolvedValue({
      userId: 'user-1',
      accountId: 'acc-1',
      role: 'admin',
      account: { plan_tier: 'pro' },
      supabase: {
        from: () => ({
          insert: () => ({
            select: () => ({
              single: mocks.insertSingle,
            }),
          }),
        }),
      },
    });

    const req = new Request('http://localhost/api/account/api-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'CRM Sync', scopes: ['contacts:read'] }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.plaintext).toBe('wacrm_live_test123');
  });
});
