import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, PATCH } from './route';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  updateEq: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

function makeDetailAdminMock() {
  const account = {
    id: 'acc-1',
    name: 'Skyline Realty',
    owner_user_id: 'user-1',
    subscription_status: 'active',
    plan_tier: 'pro',
    seat_limit: 25,
    current_period_end: '2026-12-20T00:00:00Z',
    default_currency: 'INR',
    stripe_customer_id: 'cus_1',
    stripe_subscription_id: 'sub_1',
    ai_monthly_token_limit: 500000,
    inbound_email_prefix: 'acc-1-ab',
    portal_connections: { '99acres': { connected: true } },
    settings: { brokerage_pct: 2 },
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  };

  return {
    from: (table: string) => {
      if (table === 'accounts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({ data: account, error: null }),
            }),
          }),
          update: (payload: unknown) => {
            mocks.updateEq(payload);
            return {
              eq: () => ({
                select: () => ({
                  maybeSingle: () =>
                    Promise.resolve({
                      data: { ...account, ...(payload as object) },
                      error: null,
                    }),
                }),
              }),
            };
          },
        };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [
                    {
                      id: 'prof-1',
                      user_id: 'user-1',
                      full_name: 'Asha Rao',
                      email: 'asha@skyline.in',
                      account_role: 'owner',
                      is_available: true,
                      preferred_locale: 'en',
                      created_at: '2026-11-01T00:00:00Z',
                    },
                  ],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'account_invitations') {
        return {
          select: () => ({
            eq: () => ({
              is: () => ({
                order: () => Promise.resolve({ data: [], error: null }),
              }),
            }),
          }),
        };
      }
      if (
        table === 'contacts' ||
        table === 'conversations' ||
        table === 'properties' ||
        table === 'site_visits' ||
        table === 'deals'
      ) {
        return {
          select: () => ({
            eq: () => Promise.resolve({ count: 7, error: null }),
          }),
        };
      }
      if (table === 'api_keys') {
        return {
          select: () => ({
            eq: () => ({
              is: () => ({
                order: () =>
                  Promise.resolve({
                    data: [
                      {
                        id: 'key-1',
                        name: 'Zapier',
                        key_prefix: 'wacrm_live_abcd1234',
                        scopes: ['contacts:read'],
                        last_used_at: null,
                        expires_at: null,
                        revoked_at: null,
                        created_at: '2026-11-05T00:00:00Z',
                      },
                    ],
                    error: null,
                  }),
              }),
            }),
          }),
        };
      }
      if (table === 'social_accounts') {
        return {
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: [], error: null }),
            }),
          }),
        };
      }
      if (table === 'whatsapp_config') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: {
                    id: 'wa-1',
                    phone_number_id: '100200300',
                    waba_id: '400500600',
                    business_id: '700800900',
                    onboarding_method: 'embedded_signup',
                    status: 'connected',
                    connected_at: '2026-11-02T00:00:00Z',
                    registered_at: '2026-11-02T00:00:00Z',
                    subscribed_apps_at: '2026-11-02T00:00:00Z',
                    webhook_subscribed_at: '2026-11-02T00:00:00Z',
                    embedded_signup_completed_at: '2026-11-02T00:00:00Z',
                    last_registration_error: null,
                    mirror_inbound_media: true,
                    access_token: 'SUPER_SECRET_ENCRYPTED_TOKEN',
                    verify_token: 'SUPER_SECRET_VERIFY',
                    pin_enc: 'SUPER_SECRET_PIN',
                    updated_at: '2026-11-02T00:00:00Z',
                  },
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'audit_logs') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: () =>
                  Promise.resolve({
                    data: [
                      {
                        id: 'aud-1',
                        actor_user_id: 'user-1',
                        actor_email: 'asha@skyline.in',
                        action: 'api_key.created',
                        entity_type: 'api_key',
                        entity_id: 'key-1',
                        metadata: { key_prefix: 'wacrm_live_abcd1234' },
                        ip_address: '127.0.0.1',
                        created_at: '2026-11-05T00:00:00Z',
                      },
                    ],
                    error: null,
                  }),
              }),
            }),
          }),
        };
      }
      if (table === 'ai_usage_log') {
        return {
          select: () => ({
            eq: () => ({
              gte: () =>
                Promise.resolve({
                  data: [{ total_tokens: 4500 }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'messages') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => ({
                  limit: () =>
                    Promise.resolve({
                      data: [
                        {
                          id: 'msg-1',
                          conversation_id: 'conv-1',
                          content_type: 'text',
                          template_name: null,
                          status: 'failed',
                          error_code: 131047,
                          error_title: 'Re-engagement message',
                          error_details: 'Outside 24h window',
                          created_at: '2026-12-05T10:00:00Z',
                        },
                      ],
                      error: null,
                    }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'automation_logs') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => ({
                  limit: () => Promise.resolve({ data: [], error: null }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'flow_runs') {
        return {
          select: () => ({
            eq: () => ({
              in: () => ({
                order: () => ({
                  limit: () => Promise.resolve({ data: [], error: null }),
                }),
              }),
            }),
          }),
        };
      }
      return { select: () => Promise.resolve({ data: [], error: null }) };
    },
  };
}

describe('GET /api/super-admin/tenants/[accountId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admin users with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(
      new ForbiddenError('Super admin access required')
    );

    const res = await GET(
      new Request('http://localhost/api/super-admin/tenants/acc-1'),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );
    expect(res.status).toBe(403);
  });

  it('returns 360-degree snapshot without leaking encrypted WhatsApp secrets', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'super-1',
      email: 'ops@propflow.io',
      admin: makeDetailAdminMock(),
    });

    const res = await GET(
      new Request('http://localhost/api/super-admin/tenants/acc-1'),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.tenant.id).toBe('acc-1');
    expect(json.tenant.ai_tokens_this_month).toBe(4500);
    expect(json.counts.contacts).toBe(7);
    expect(json.whatsapp.has_access_token).toBe(true);
    expect(json.whatsapp.access_token).toBeUndefined();
    expect(json.whatsapp.verify_token).toBeUndefined();
    expect(json.whatsapp.pin_enc).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain('SUPER_SECRET');
  });

  it('returns scrubbed diagnostic bundle with attachment header on ?export=1', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'super-1',
      email: 'ops@propflow.io',
      admin: makeDetailAdminMock(),
    });

    const res = await GET(
      new Request('http://localhost/api/super-admin/tenants/acc-1?export=1'),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toBe(
      'attachment; filename="diagnostic-acc-1.json"'
    );
    const raw = await res.text();
    expect(raw).not.toContain('SUPER_SECRET');
    const parsed = JSON.parse(raw);
    expect(parsed.diagnostics.failed_messages).toHaveLength(1);
    expect(parsed.diagnostics.failed_messages[0].error_code).toBe(131047);
  });
});

describe('PATCH /api/super-admin/tenants/[accountId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admin users with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(
      new ForbiddenError('Super admin access required')
    );

    const req = new Request('http://localhost/api/super-admin/tenants/acc-1', {
      method: 'PATCH',
      body: JSON.stringify({ plan_tier: 'pro' }),
    });
    const res = await PATCH(req, {
      params: Promise.resolve({ accountId: 'acc-1' }),
    });
    expect(res.status).toBe(403);
  });

  it('updates plan_tier, seat_limit, and ai_monthly_token_limit', async () => {
    const updatedRow = {
      id: 'acc-1',
      name: 'Skyline Realty',
      subscription_status: 'active',
      plan_tier: 'pro',
      seat_limit: 25,
      current_period_end: null,
      ai_monthly_token_limit: 500000,
    };

    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'super-1',
      email: 'ops@propflow.io',
      admin: {
        from: () => ({
          update: (payload: unknown) => {
            mocks.updateEq(payload);
            return {
              eq: () => ({
                select: () => ({
                  maybeSingle: () =>
                    Promise.resolve({ data: updatedRow, error: null }),
                }),
              }),
            };
          },
        }),
      },
    });

    const req = new Request('http://localhost/api/super-admin/tenants/acc-1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription_status: 'active',
        plan_tier: 'pro',
        seat_limit: 25,
        ai_monthly_token_limit: 500000,
      }),
    });
    const res = await PATCH(req, {
      params: Promise.resolve({ accountId: 'acc-1' }),
    });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ tenant: updatedRow });
    expect(mocks.updateEq).toHaveBeenCalledWith({
      subscription_status: 'active',
      plan_tier: 'pro',
      seat_limit: 25,
      ai_monthly_token_limit: 500000,
    });
  });
});
