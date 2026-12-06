import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { NextRequest } from 'next/server';
import { META_SOCIAL_GRAPH_VERSION } from '@/lib/meta/constants';

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  activeSocialAccounts: [] as Array<{ platform: string }>,
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    getCurrentAccount: mocks.getCurrentAccount,
  };
});

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: async () => ({
            data: mocks.activeSocialAccounts,
            error: null,
          }),
        }),
      }),
    }),
  }),
}));

describe('GET /api/social/connect', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.activeSocialAccounts = [];
    process.env = {
      ...originalEnv,
      META_APP_ID: 'test-meta-app-id',
      NEXT_PUBLIC_SITE_URL: 'https://crm.example.com',
      ENCRYPTION_KEY:
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    };
  });

  it('rejects agent role with 403', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'agent',
      accountId: 'acc-1',
      userId: 'user-1',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    const req = new NextRequest(
      'http://localhost/api/social/connect?platform=instagram'
    );
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('rejects viewer role with 403', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'viewer',
      accountId: 'acc-1',
      userId: 'user-1',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    const req = new NextRequest(
      'http://localhost/api/social/connect?platform=instagram'
    );
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('rejects starter plan with 403 plan_upgrade_required', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      userId: 'user-1',
      account: { plan_tier: 'starter', subscription_status: 'active' },
    });

    const req = new NextRequest(
      'http://localhost/api/social/connect?platform=instagram'
    );
    const res = await GET(req);
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({
      code: 'plan_upgrade_required',
    });
  });

  it('rejects expired trial with 402 trial_expired', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'owner',
      accountId: 'acc-1',
      userId: 'user-1',
      account: {
        plan_tier: 'growth',
        subscription_status: 'trialing',
        current_period_end: '2020-01-01T00:00:00Z',
      },
    });

    const req = new NextRequest(
      'http://localhost/api/social/connect?platform=instagram'
    );
    const res = await GET(req);
    expect(res.status).toBe(402);
    await expect(res.json()).resolves.toMatchObject({
      code: 'trial_expired',
    });
  });

  it('rejects when active social accounts hit the plan limit', async () => {
    mocks.activeSocialAccounts = [
      { platform: 'facebook' },
      { platform: 'other' },
    ];
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      userId: 'user-1',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    const req = new NextRequest(
      'http://localhost/api/social/connect?platform=instagram'
    );
    const res = await GET(req);
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({
      code: 'social_account_limit_reached',
    });
  });

  it('redirects admin to facebook oauth dialog with instagram scopes and sets CSRF state cookie', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      userId: 'user-1',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    const req = new NextRequest(
      'http://localhost/api/social/connect?platform=instagram'
    );
    const res = await GET(req);
    expect(res.status).toBe(307); // NextResponse.redirect
    const location = res.headers.get('location');
    expect(location).toContain(
      `facebook.com/${META_SOCIAL_GRAPH_VERSION}/dialog/oauth`
    );
    expect(location).toContain('client_id=test-meta-app-id');
    expect(location).toContain('response_type=code');
    expect(location).toContain('auth_type=rerequest');
    expect(location).toContain('instagram_content_publish');
    expect(location).toContain('business_management');

    const stateParam = new URL(location!).searchParams.get('state');
    expect(stateParam).toBeTruthy();
    expect(stateParam).toContain('.');
    const stateCookie = res.cookies.get('social_oauth_state');
    expect(stateCookie?.value).toMatch(/^[a-f0-9]{64}$/);
    expect(stateCookie?.httpOnly).toBe(true);
    expect(stateCookie?.sameSite).toBe('lax');
  });

  it('redirects admin to facebook oauth dialog with facebook page scopes', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'owner',
      accountId: 'acc-1',
      userId: 'user-1',
      account: { plan_tier: 'pro', subscription_status: 'active' },
    });

    const req = new NextRequest(
      'http://localhost/api/social/connect?platform=facebook'
    );
    const res = await GET(req);
    expect(res.status).toBe(307);
    const location = res.headers.get('location');
    expect(location).toContain(
      `facebook.com/${META_SOCIAL_GRAPH_VERSION}/dialog/oauth`
    );
    expect(location).toContain('response_type=code');
    expect(location).toContain('auth_type=rerequest');
    expect(location).toContain('pages_manage_posts');
    expect(location).toContain('business_management');
  });

  it('uses config_id with code response_type instead of scope when NEXT_PUBLIC_META_SOCIAL_CONFIG_ID is set', async () => {
    process.env.NEXT_PUBLIC_META_SOCIAL_CONFIG_ID = 'social-config-999';
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      userId: 'user-1',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    const req = new NextRequest(
      'http://localhost/api/social/connect?platform=instagram'
    );
    const res = await GET(req);
    expect(res.status).toBe(307);
    const location = res.headers.get('location');
    expect(location).toContain('config_id=social-config-999');
    expect(location).toContain('response_type=code');
    expect(location).not.toContain('override_default_response_type=');
    expect(location).not.toContain('scope=');
  });

  it('redirects browser navigations back to /social-media?social_error=... on social limit reached', async () => {
    mocks.activeSocialAccounts = [
      { platform: 'facebook' },
      { platform: 'other' },
    ];
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      userId: 'user-1',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    const req = new NextRequest(
      'http://localhost/api/social/connect?platform=instagram',
      { headers: { accept: 'text/html,application/xhtml+xml' } }
    );
    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'https://crm.example.com/social-media?social_error=social_account_limit_reached'
    );
  });

  it('redirects browser navigations for lead_ads back to /integrations?social_error=... on role failure', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'agent',
      accountId: 'acc-1',
      userId: 'user-1',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    const req = new NextRequest(
      'http://localhost/api/social/connect?platform=lead_ads',
      { headers: { accept: 'text/html' } }
    );
    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'https://crm.example.com/integrations?social_error=forbidden'
    );
  });
});
