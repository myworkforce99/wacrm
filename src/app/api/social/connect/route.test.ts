import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { NextRequest } from 'next/server';
import { META_SOCIAL_GRAPH_VERSION } from '@/lib/meta/constants';

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
}));

vi.mock('@/lib/auth/account', () => ({
  getCurrentAccount: mocks.getCurrentAccount,
}));

describe('GET /api/social/connect', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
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
    });

    const req = new NextRequest(
      'http://localhost/api/social/connect?platform=instagram'
    );
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('redirects admin to facebook oauth dialog with instagram scopes and sets CSRF state cookie', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      userId: 'user-1',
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
});
