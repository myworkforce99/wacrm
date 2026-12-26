import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  invalidatePlanCatalogCache: vi.fn(),
  loadPlanCatalog: vi.fn(),
  recordSuperAdminAudit: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

vi.mock('@/lib/billing/catalog', async () => {
  const actual = await vi.importActual<typeof import('@/lib/billing/catalog')>(
    '@/lib/billing/catalog'
  );
  return {
    ...actual,
    invalidatePlanCatalogCache: mocks.invalidatePlanCatalogCache,
    loadPlanCatalog: mocks.loadPlanCatalog,
  };
});

vi.mock('@/lib/super-admin/audit', () => ({
  recordSuperAdminAudit: mocks.recordSuperAdminAudit,
}));

import { GET, PATCH } from './route';
import { buildFallbackCatalog } from '@/lib/billing/catalog';

describe('/api/super-admin/billing-config', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadPlanCatalog.mockResolvedValue(buildFallbackCatalog());
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await GET();
    expect(res.status).toBe(403);
  });

  it('returns trial settings and ordered plan definitions on GET', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {},
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.trial).toEqual({
      default_trial_days: 14,
      default_trial_plan_tier: 'starter',
      trial_expiry_mode: 'days',
    });
    expect(json.plans).toHaveLength(3);
    expect(json.plans.map((p: { id: string }) => p.id)).toEqual([
      'starter',
      'growth',
      'pro',
    ]);
  });

  it('validates PATCH payload cleanly', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {},
    });

    const res = await PATCH(
      new Request('http://localhost/api/super-admin/billing-config', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      })
    );
    expect(res.status).toBe(400);
  });

  it('persists trial defaults & plan updates, invalidates cache, and logs audit', async () => {
    const upsertCalls: Array<{ table: string; payload: unknown }> = [];
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        from: (table: string) => ({
          upsert: (payload: unknown) => {
            upsertCalls.push({ table, payload });
            return Promise.resolve({ error: null });
          },
        }),
      },
    });

    const res = await PATCH(
      new Request('http://localhost/api/super-admin/billing-config', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          trial: {
            default_trial_days: 21,
            default_trial_plan_tier: 'growth',
            trial_expiry_mode: 'days',
          },
          plan: {
            id: 'starter',
            name: 'Starter',
            description: 'Starter plan',
            currency: 'inr',
            monthly_price: 2999,
            seat_limit: 5,
            monthly_ai_tokens: 100000,
            max_broadcast_recipients: 100,
            max_social_accounts: 1,
            features: {
              ai_drafts: true,
              ai_auto_reply: false,
              broadcasts: true,
              flows: false,
              social_media: true,
              api_access: false,
            },
            stripe_price_id: 'price_starter_inr',
            is_popular: false,
            is_visible: true,
            sort_order: 1,
          },
        }),
      })
    );

    expect(res.status).toBe(200);
    expect(upsertCalls).toHaveLength(2);
    expect(upsertCalls[0].table).toBe('platform_settings');
    expect(upsertCalls[1].table).toBe('plan_configs');
    expect(mocks.invalidatePlanCatalogCache).toHaveBeenCalledTimes(1);
    expect(mocks.recordSuperAdminAudit).toHaveBeenCalledTimes(2);
  });
});
