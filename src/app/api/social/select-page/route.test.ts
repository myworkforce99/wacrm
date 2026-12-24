import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST, DELETE } from './route';
import { NextRequest } from 'next/server';
import {
  encodePendingPagesCookie,
  savePendingPageSelection,
  SOCIAL_OAUTH_PENDING_PAGES_COOKIE,
} from '@/lib/social/oauth-page-selection';

const pendingStore = new Map<
  string,
  {
    id: string;
    account_id: string;
    user_id: string;
    payload_enc: string;
    expires_at: string;
  }
>();

vi.mock('@/lib/flows/admin-client', () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      if (table !== 'social_oauth_pending_selections') return {};
      return {
        insert: (row: {
          account_id: string;
          user_id: string;
          payload_enc: string;
          expires_at: string;
        }) => ({
          select: () => ({
            single: async () => {
              const id = '11111111-1111-4111-8111-111111111111';
              pendingStore.set(id, { id, ...row });
              return { data: { id }, error: null };
            },
          }),
        }),
        select: () => {
          const filters: Record<string, string> = {};
          const chain = {
            eq: (col: string, val: string) => {
              filters[col] = val;
              return chain;
            },
            maybeSingle: async () => {
              const row = pendingStore.get(filters.id);
              if (
                !row ||
                row.user_id !== filters.user_id ||
                row.account_id !== filters.account_id
              ) {
                return { data: null, error: null };
              }
              return { data: row, error: null };
            },
          };
          return chain;
        },
        delete: () => {
          const filters: Record<string, string> = {};
          const chain: Record<string, unknown> = {
            lt: () => Promise.resolve({ error: null }),
            eq: (col: string, val: string) => {
              filters[col] = val;
              if (
                filters.id &&
                filters.user_id &&
                filters.account_id &&
                pendingStore.get(filters.id)?.user_id === filters.user_id &&
                pendingStore.get(filters.id)?.account_id === filters.account_id
              ) {
                pendingStore.delete(filters.id);
              }
              return chain;
            },
          };
          return chain;
        },
      };
    },
  }),
}));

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
    pendingStore.clear();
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
    const res = await DELETE(
      new NextRequest('http://localhost/api/social/select-page', {
        method: 'DELETE',
      })
    );
    expect(res.status).toBe(200);
    expect(res.cookies.get(SOCIAL_OAUTH_PENDING_PAGES_COOKIE)?.value).toBe('');
  });

  it('stores 20+ Meta pages server-side in a <200-byte cookie without exceeding 4 KB', async () => {
    const manyCandidates = Array.from({ length: 20 }, (_, i) => ({
      id: `page-${i + 1}`,
      name: `PropFlow Realty Branch ${i + 1} Luxury Homes`,
      accessToken: `EAAB_VERY_LONG_META_PAGE_ACCESS_TOKEN_${i}_${'x'.repeat(220)}`,
      avatarUrl: null,
    }));

    const cookieToken = await savePendingPageSelection({
      platform: 'facebook',
      dbPlatform: 'facebook',
      isLeadAds: false,
      accountId: 'acc-1',
      userId: 'user-1',
      tokenExpiresAt: null,
      iat: Date.now(),
      candidates: manyCandidates,
    });

    expect(cookieToken.length).toBeLessThan(200);

    const getRes = await GET(
      new NextRequest('http://localhost/api/social/select-page', {
        headers: {
          cookie: `${SOCIAL_OAUTH_PENDING_PAGES_COOKIE}=${cookieToken}`,
        },
      })
    );
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.pages).toHaveLength(20);
    expect(getJson.pages[19].id).toBe('page-20');

    const postRes = await POST(
      new NextRequest('http://localhost/api/social/select-page', {
        method: 'POST',
        headers: {
          cookie: `${SOCIAL_OAUTH_PENDING_PAGES_COOKIE}=${cookieToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ page_id: 'page-20' }),
      })
    );
    expect(postRes.status).toBe(200);
    expect(pendingStore.size).toBe(0);
  });
});
