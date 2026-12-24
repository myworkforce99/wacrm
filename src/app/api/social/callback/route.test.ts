import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { NextRequest } from 'next/server';
import {
  createSocialOAuthState,
  SOCIAL_OAUTH_STATE_COOKIE,
  type SocialOAuthPlatform,
} from '@/lib/social/oauth-state';

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  encryptToken: vi.fn().mockReturnValue('enc-token'),
  subscribePageToLeadgen: vi.fn().mockResolvedValue({ success: true }),
  upsert: vi.fn(),
  pendingInsert: vi.fn(),
  supabase: {
    from: vi.fn(),
  },
}));

vi.mock('@/lib/flows/admin-client', () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      if (table !== 'social_oauth_pending_selections') return {};
      return {
        delete: () => ({
          lt: () => Promise.resolve({ error: null }),
        }),
        insert: (row: Record<string, unknown>) => {
          mocks.pendingInsert(row);
          return {
            select: () => ({
              single: async () => ({
                data: { id: '22222222-2222-4222-8222-222222222222' },
                error: null,
              }),
            }),
          };
        },
      };
    },
  }),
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

function buildCallbackRequest(
  query: string,
  platform: SocialOAuthPlatform = 'instagram',
  overrides?: { userId?: string; accountId?: string; omitCookie?: boolean }
) {
  const { state, nonce } = createSocialOAuthState({
    platform,
    userId: overrides?.userId ?? 'user-1',
    accountId: overrides?.accountId ?? 'acc-1',
  });
  return new NextRequest(
    `http://localhost/api/social/callback?${query}&state=${encodeURIComponent(state)}`,
    overrides?.omitCookie
      ? undefined
      : {
          headers: {
            cookie: `${SOCIAL_OAUTH_STATE_COOKIE}=${nonce}`,
          },
        }
  );
}

describe('GET /api/social/callback', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = {
      ...originalEnv,
      META_APP_ID: 'app-123',
      META_APP_SECRET: 'secret-456',
      NEXT_PUBLIC_SITE_URL: 'https://crm.example.com',
      ENCRYPTION_KEY:
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    };
    mocks.getCurrentAccount.mockResolvedValue({
      userId: 'user-1',
      accountId: 'acc-1',
      role: 'admin',
    });
    mocks.upsert.mockResolvedValue({ error: null });
    mocks.supabase.from.mockReturnValue({
      upsert: mocks.upsert,
    });
  });

  it('rejects forged or missing CSRF state cookie and clears cookie', async () => {
    const reqNoCookie = buildCallbackRequest('code=code-abc', 'instagram', {
      omitCookie: true,
    });
    const res1 = await GET(reqNoCookie);
    expect(res1.status).toBe(307);
    expect(res1.headers.get('location')).toBe(
      'https://crm.example.com/social-media?error=invalid_state'
    );
    expect(res1.cookies.get(SOCIAL_OAUTH_STATE_COOKIE)?.value).toBe('');

    // Unsigned legacy base64 state with spoofed cookie should fail
    const legacyState = Buffer.from(
      JSON.stringify({ platform: 'instagram' })
    ).toString('base64');
    const reqUnsigned = new NextRequest(
      `http://localhost/api/social/callback?code=code-abc&state=${encodeURIComponent(legacyState)}`,
      {
        headers: {
          cookie: `${SOCIAL_OAUTH_STATE_COOKIE}=fake-nonce`,
        },
      }
    );
    const res2 = await GET(reqUnsigned);
    expect(res2.status).toBe(307);
    expect(res2.headers.get('location')).toBe(
      'https://crm.example.com/social-media?error=invalid_state'
    );

    // State signed for another user/account should fail
    const reqOtherUser = buildCallbackRequest('code=code-abc', 'instagram', {
      userId: 'attacker-user',
    });
    const res3 = await GET(reqOtherUser);
    expect(res3.status).toBe(307);
    expect(res3.headers.get('location')).toBe(
      'https://crm.example.com/social-media?error=invalid_state'
    );
  });

  it('redirects to /integrations on oauth cancellation when platform is lead_ads', async () => {
    const req = buildCallbackRequest('error=access_denied', 'lead_ads');
    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'https://crm.example.com/integrations?error=oauth_cancelled'
    );
    expect(res.cookies.get(SOCIAL_OAUTH_STATE_COOKIE)?.value).toBe('');
  });

  it('exchanges short-lived token for long-lived token and finds instagram business account on a secondary page', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        json: async () => ({ access_token: 'short-tok-1', expires_in: 3600 }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          access_token: 'long-tok-60d',
          expires_in: 5184000,
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          data: [
            { id: 'page-1', name: 'Personal Page', access_token: 'ptok-1' },
            {
              id: 'page-2',
              name: 'Realty Page',
              access_token: 'ptok-2',
              instagram_business_account: { id: 'ig-999' },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({ instagram_business_account: undefined }),
      })
      .mockResolvedValueOnce({
        json: async () => ({ data: [] }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          name: 'Prestige Homes',
          profile_picture_url: 'https://cdn.example.com/ig.jpg',
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const req = buildCallbackRequest('code=code-abc', 'instagram');
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'https://crm.example.com/social-media?connected=instagram'
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('grant_type=fb_exchange_token')
    );
    expect(mocks.encryptToken).toHaveBeenCalledWith('long-tok-60d');
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        account_id: 'acc-1',
        platform: 'instagram',
        platform_user_id: 'ig-999',
        display_name: 'Prestige Homes',
      }),
      expect.any(Object)
    );
  });

  it('falls back to /me/assigned_pages when /me/accounts returns empty (Business Login BISU token)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        json: async () => ({ access_token: 'bisu-tok-1' }),
      })
      .mockResolvedValueOnce({
        json: async () => ({ data: [] }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          data: [
            {
              id: 'page-777',
              name: 'Assigned Realty Page',
              access_token: 'page-tok-777',
            },
          ],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const req = buildCallbackRequest('code=code-xyz', 'facebook');
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'https://crm.example.com/social-media?connected=facebook'
    );
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        account_id: 'acc-1',
        platform: 'facebook',
        platform_user_id: 'page-777',
        display_name: 'Assigned Realty Page',
      }),
      expect.any(Object)
    );
  });

  it('falls back to /me/businesses owned_pages when /me/accounts and /me/assigned_pages return empty', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        json: async () => ({ access_token: 'user-tok-1' }),
      })
      .mockResolvedValueOnce({
        json: async () => ({ data: [] }),
      })
      .mockResolvedValueOnce({
        json: async () => ({ data: [] }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          data: [
            {
              id: 'biz-1',
              owned_pages: {
                data: [
                  {
                    id: 'page-888',
                    name: 'Business Owned Page',
                    access_token: 'page-tok-888',
                  },
                ],
              },
            },
          ],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const req = buildCallbackRequest('code=code-biz', 'facebook');
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'https://crm.example.com/social-media?connected=facebook'
    );
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        account_id: 'acc-1',
        platform: 'facebook',
        platform_user_id: 'page-888',
        display_name: 'Business Owned Page',
      }),
      expect.any(Object)
    );
  });

  it('uses connected_instagram_account when instagram_business_account is absent', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        json: async () => ({ access_token: 'user-tok-1' }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          data: [
            {
              id: 'page-1',
              name: 'Realty Page',
              access_token: 'ptok-1',
              connected_instagram_account: { id: 'ig-connected-1' },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          username: 'bussirealty',
          profile_picture_url: 'https://cdn.example.com/ig2.jpg',
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const req = buildCallbackRequest('code=code-conn', 'instagram');
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'https://crm.example.com/social-media?connected=instagram'
    );
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        platform: 'instagram',
        platform_user_id: 'ig-connected-1',
        display_name: '@bussirealty',
      }),
      expect.any(Object)
    );
  });

  it('falls back to /me/businesses owned_instagram_accounts when page has no linked IG field', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        json: async () => ({ access_token: 'user-tok-1' }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          data: [{ id: 'page-1', name: 'Realty Page', access_token: 'ptok-1' }],
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({}),
      })
      .mockResolvedValueOnce({
        json: async () => ({ data: [] }),
      })
      .mockResolvedValueOnce({
        json: async () => ({ data: [] }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          data: [
            {
              id: 'biz-1',
              owned_instagram_accounts: { data: [{ id: 'ig-biz-555' }] },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          name: 'Bussi Studio',
          profile_picture_url: 'https://cdn.example.com/ig3.jpg',
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const req = buildCallbackRequest('code=code-biz-ig', 'instagram');
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'https://crm.example.com/social-media?connected=instagram'
    );
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        platform: 'instagram',
        platform_user_id: 'ig-biz-555',
        display_name: 'Bussi Studio',
      }),
      expect.any(Object)
    );
  });

  it('redirects to /integrations?error=leadgen_subscribe_failed when Meta Lead Ads subscription fails', async () => {
    mocks.subscribePageToLeadgen.mockResolvedValueOnce({
      success: false,
      error: 'Missing pages_manage_metadata permission',
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        json: async () => ({ access_token: 'user-tok-1' }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          data: [
            {
              id: 'page-1',
              name: 'Realty Page',
              access_token: 'ptok-1',
            },
          ],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const req = buildCallbackRequest('code=code-lead', 'lead_ads');
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'https://crm.example.com/integrations?error=leadgen_subscribe_failed'
    );
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('redirects to ?select_page=1 and sets a compact server-referenced pending pages cookie when 10+ Facebook pages exist', async () => {
    const pages = Array.from({ length: 12 }, (_, i) => ({
      id: `page-${i + 1}`,
      name: `Realty Page ${i + 1}`,
      access_token: `ptok-${i + 1}-${'z'.repeat(200)}`,
    }));

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        json: async () => ({ access_token: 'user-tok-1' }),
      })
      .mockResolvedValueOnce({
        json: async () => ({ data: pages }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const req = buildCallbackRequest('code=code-multi', 'facebook');
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'https://crm.example.com/social-media?select_page=1'
    );
    const cookieVal = res.cookies.get('social_oauth_pending_pages')?.value;
    expect(cookieVal).toBeTruthy();
    expect(cookieVal!.length).toBeLessThan(200);
    expect(mocks.pendingInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        account_id: 'acc-1',
        user_id: 'user-1',
      })
    );
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
