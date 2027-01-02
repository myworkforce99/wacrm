import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  insertSingle: vi.fn(),
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

vi.mock('@/lib/flows/admin-client', () => ({
  supabaseAdmin: () => ({
    from: () => ({
      insert: () => ({
        select: () => ({
          single: mocks.insertSingle,
        }),
      }),
    }),
  }),
}));

describe('POST /api/flows plan gating', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.insertSingle.mockResolvedValue({
      data: { id: 'flow-1', name: 'Site Visit Bot' },
      error: null,
    });
  });

  it('rejects starter plan with 403 plan_upgrade_required', async () => {
    mocks.requireRole.mockResolvedValue({
      userId: 'user-1',
      accountId: 'acc-1',
      role: 'agent',
      account: { plan_tier: 'starter', subscription_status: 'active' },
    });

    const res = await POST(
      new Request('http://localhost/api/flows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Test Flow' }),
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
      new Request('http://localhost/api/flows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Test Flow' }),
      })
    );

    expect(res.status).toBe(402);
    await expect(res.json()).resolves.toMatchObject({
      code: 'trial_expired',
    });
  });

  it('returns 403 when requireRole(admin) rejects agent/viewer callers', async () => {
    mocks.requireRole.mockRejectedValue(
      new ForbiddenError("This action requires the 'admin' role or higher")
    );

    const res = await POST(
      new Request('http://localhost/api/flows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Blocked Flow' }),
      })
    );

    expect(mocks.requireRole).toHaveBeenCalledWith('admin');
    expect(res.status).toBe(403);
  });

  it('allows growth plan admins to create flows', async () => {
    mocks.requireRole.mockResolvedValue({
      userId: 'user-1',
      accountId: 'acc-1',
      role: 'admin',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    const res = await POST(
      new Request('http://localhost/api/flows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Site Visit Bot' }),
      })
    );

    expect(mocks.requireRole).toHaveBeenCalledWith('admin');
    expect(res.status).toBe(201);
  });
});
