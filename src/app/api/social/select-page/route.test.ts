import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST, DELETE } from './route';
import { NextRequest } from 'next/server';
import {
  encodePendingPagesCookie,
  SOCIAL_OAUTH_PENDING_PAGES_COOKIE,
} from '@/lib/social/oauth-page-selection';

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  encryptToken: vi.fn().mockReturnValue('enc-page-token'),
  subscribePageToLeadgen: vi.fn().mockResolvedValue({ success: true }),
  upsert: vi.fn(),
  accountSelect: vi.fn(),
  accountUpdate: vi.fn(),
  supabase: {
    from: vi.fn(),
  },
}));

vi.mock('@/lib/auth/account', () => ({
  getCurrentAccount: mocks.getCurrentAccount,
}));

vi.mock('@/lib/social/encryption', () => ({
  encryptToken: mocks.encryptToken,
}));

vi.mock('@/lib/social/meta-api', () => ({
  subscribePageToLeadgen: mocks.subscribePageToLeadgen,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi
    .fn()
    .mockImplementation(() => Promise.resolve(mocks.supabase)),
}));

describe('/api/social/select-page', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = {
      ...originalEnv,
      ENCRYPTION_KEY:
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    };
    mocks.getCurrentAccount.mockResolvedValue({
      userId: 'user-1',
      accountId: 'acc-1',
      role: 'admin',
    });
    mocks.upsert.mockResolvedValue({ error: null });
    mocks.accountSelect.mockReturnValue({
      eq: vi.fn().mockReturnValue({
        maybeSingle: vi
          .fn()
          .mockResolvedValue({ data: { portal_connections: {} } }),
      }),
    });
    mocks.accountUpdate.mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    });
    mocks.supabase.from.mockImplementation((table: string) => {
      if (table === 'social_accounts') {
        return { upsert: mocks.upsert };
      }
      if (table === 'accounts') {
        return {
          select: mocks.accountSelect,
          update: mocks.accountUpdate,
        };
      }
      return {};
    });
  });

  function makeCookie(overrides?: { userId?: string; accountId?: string }) {
    return encodePendingPagesCookie({
      platform: 'facebook',
      dbPlatform: 'facebook',
      isLeadAds: false,
      accountId: overrides?.accountId ?? 'acc-1',
      userId: overrides?.userId ?? 'user-1',
      tokenExpiresAt: null,
      iat: Date.now(),
      candidates: [
        {
          id: 'page-1',
          name: 'Skyline Realty',
          accessToken: 'tok-1',
          avatarUrl: null,
        },
        {
          id: 'page-2',
          name: 'Metro Homes',
          accessToken: 'tok-2',
          avatarUrl: null,
        },
      ],
    });
  }

  it('GET returns candidate pages without exposing access tokens', async () => {
    const cookieVal = makeCookie();
    const req = new NextRequest('http://localhost/api/social/select-page', {
      headers: {
        cookie: `${SOCIAL_OAUTH_PENDING_PAGES_COOKIE}=${cookieVal}`,
      },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({
      platform: 'facebook',
      pages: [
        { id: 'page-1', name: 'Skyline Realty', avatarUrl: null },
        { id: 'page-2', name: 'Metro Homes', avatarUrl: null },
      ],
    });
    expect(JSON.stringify(json)).not.toContain('tok-1');
    expect(JSON.stringify(json)).not.toContain('tok-2');
  });

  it('GET rejects pending pages cookie belonging to another user', async () => {
    const cookieVal = makeCookie({ userId: 'other-user' });
    const req = new NextRequest('http://localhost/api/social/select-page', {
      headers: {
        cookie: `${SOCIAL_OAUTH_PENDING_PAGES_COOKIE}=${cookieVal}`,
      },
    });

    const res = await GET(req);
    expect(res.status).toBe(404);
  });

  it('POST connects the chosen page and clears the pending cookie', async () => {
    const cookieVal = makeCookie();
    const req = new NextRequest('http://localhost/api/social/select-page', {
      method: 'POST',
      headers: {
        cookie: `${SOCIAL_OAUTH_PENDING_PAGES_COOKIE}=${cookieVal}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ page_id: 'page-2' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({
      success: true,
      platform: 'facebook',
      pageName: 'Metro Homes',
    });
    expect(mocks.encryptToken).toHaveBeenCalledWith('tok-2');
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        account_id: 'acc-1',
        platform: 'facebook',
        platform_user_id: 'page-2',
        display_name: 'Metro Homes',
      }),
      expect.any(Object)
    );
    expect(res.cookies.get(SOCIAL_OAUTH_PENDING_PAGES_COOKIE)?.value).toBe('');
  });

  it('DELETE clears the pending cookie', async () => {
    const res = await DELETE();
    expect(res.status).toBe(200);
    expect(res.cookies.get(SOCIAL_OAUTH_PENDING_PAGES_COOKIE)?.value).toBe('');
  });
});
