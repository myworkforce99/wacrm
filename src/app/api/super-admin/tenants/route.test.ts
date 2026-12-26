import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

import { GET } from './route';

function makeAdminMock() {
  const accounts = [
    {
      id: 'acc-1',
      name: 'Skyline Realty',
      owner_user_id: 'user-1',
      subscription_status: 'active',
      plan_tier: 'pro',
      seat_limit: 25,
      current_period_end: '2026-12-20T00:00:00Z',
      ai_monthly_token_limit: 2000000,
      stripe_customer_id: 'cus_skyline_99',
      stripe_subscription_id: 'sub_skyline_99',
      created_at: '2026-11-01T00:00:00Z',
    },
    {
      id: 'acc-2',
      name: 'Metro Homes',
      owner_user_id: 'user-2',
      subscription_status: 'trialing',
      plan_tier: 'starter',
      seat_limit: 3,
      current_period_end: '2026-12-08T00:00:00Z',
      ai_monthly_token_limit: null,
      stripe_customer_id: 'cus_metro_42',
      stripe_subscription_id: null,
      created_at: '2026-11-10T00:00:00Z',
    },
  ];

  const profiles = [
    {
      account_id: 'acc-1',
      user_id: 'user-1',
      full_name: 'Asha Rao',
      email: 'asha@skyline.in',
      account_role: 'owner',
    },
    {
      account_id: 'acc-2',
      user_id: 'user-2',
      full_name: 'Vikram Mehta',
      email: 'vikram@metro.in',
      account_role: 'owner',
    },
  ];

  const waConfigs = [
    {
      account_id: 'acc-1',
      phone_number_id: '9988776655',
      waba_id: '1122334455',
      status: 'connected',
      onboarding_method: 'embedded_signup',
      registered_at: '2026-11-02T00:00:00Z',
      last_registration_error: null,
      mirror_inbound_media: true,
    },
  ];

  const aiLogs = [{ account_id: 'acc-1', total_tokens: 12500 }];

  return {
    from: (table: string) => {
      if (table === 'accounts') {
        const chain = {
          order: () => chain,
          limit: () => chain,
          eq: () => chain,
          then: (resolve: (val: unknown) => void) =>
            resolve({ data: accounts, error: null }),
        };
        return { select: () => chain };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            in: () => Promise.resolve({ data: profiles, error: null }),
          }),
        };
      }
      if (table === 'whatsapp_config') {
        return {
          select: () => ({
            in: () => Promise.resolve({ data: waConfigs, error: null }),
          }),
        };
      }
      if (table === 'ai_usage_log') {
        return {
          select: () => ({
            in: () => ({
              gte: () => Promise.resolve({ data: aiLogs, error: null }),
            }),
          }),
        };
      }
      return { select: () => Promise.resolve({ data: [], error: null }) };
    },
  };
}

describe('GET /api/super-admin/tenants', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValueOnce(new ForbiddenError());
    const res = await GET(
      new Request('http://localhost/api/super-admin/tenants')
    );
    expect(res.status).toBe(403);
  });

  it('returns pagination metadata and hydrates stripe IDs', async () => {
    mocks.requireSuperAdmin.mockResolvedValueOnce({
      userId: 'sa-1',
      email: 'ops@example.com',
      admin: makeAdminMock(),
    });

    const res = await GET(
      new Request('http://localhost/api/super-admin/tenants?limit=1&offset=1')
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.total_count).toBe(2);
    expect(json.limit).toBe(1);
    expect(json.offset).toBe(1);
    expect(json.tenants).toHaveLength(1);
    expect(json.tenants[0].id).toBe('acc-2');
    expect(json.tenants[0].stripe_customer_id).toBe('cus_metro_42');
  });

  it('matches search query against phone_number_id, waba_id, and stripe_customer_id', async () => {
    for (const q of ['9988776655', '1122334455', 'cus_skyline_99']) {
      mocks.requireSuperAdmin.mockResolvedValueOnce({
        userId: 'sa-1',
        email: 'ops@example.com',
        admin: makeAdminMock(),
      });
      const res = await GET(
        new Request(`http://localhost/api/super-admin/tenants?q=${q}`)
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.total_count).toBe(1);
      expect(json.tenants[0].id).toBe('acc-1');
    }
  });
});
