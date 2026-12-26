import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// --- Scenario knobs the mock reads -----------------------------------------
// `mockUser`         — what getUser() resolves to (a refreshed session ⇒ user,
//                      or null for the logged-out path).
// `refreshedCookies` — cookies Supabase writes via setAll() during getUser(),
//                      i.e. the freshly *rotated* auth token. The whole point
//                      of the test is that these must survive onto whatever
//                      response the middleware returns — including redirects.
let mockUser: { id: string } | null = null;
let mockAuthError: { message: string } | null = null;
let mockSubscriptionStatus = 'active';
let mockCurrentPeriodEnd: string | null = null;
let accountQueryCount = 0;
let refreshedCookies: Array<{
  name: string;
  value: string;
  options: Record<string, unknown>;
}> = [];

vi.mock('@supabase/ssr', () => ({
  createServerClient: (
    _url: string,
    _key: string,
    opts: {
      cookies: { setAll: (c: typeof refreshedCookies) => void };
    }
  ) => ({
    auth: {
      // Mirrors real auth-js: an expired access token is transparently
      // refreshed inside getUser(), which rotates the refresh token and
      // pushes the new cookies through setAll() before resolving.
      getUser: async () => {
        if (refreshedCookies.length) opts.cookies.setAll(refreshedCookies);
        return { data: { user: mockUser }, error: mockAuthError };
      },
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              account_id: 'mock-account',
              subscription_status: mockSubscriptionStatus,
            },
          }),
          single: async () => {
            if (table === 'accounts') accountQueryCount++;
            return {
              data: {
                account_id: 'mock-account',
                subscription_status: mockSubscriptionStatus,
                current_period_end: mockCurrentPeriodEnd,
              },
            };
          },
        }),
      }),
    }),
  }),
}));

// Imported after the mock is registered.
const { middleware } = await import('./middleware');
const { signSubCheckCookie, SUB_CHECK_COOKIE_NAME } =
  await import('@/lib/billing/sub-cookie');

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
  process.env.ENCRYPTION_KEY =
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  mockUser = null;
  mockAuthError = null;
  mockSubscriptionStatus = 'active';
  mockCurrentPeriodEnd = null;
  accountQueryCount = 0;
  refreshedCookies = [];
});

afterEach(() => vi.clearAllMocks());

const ROTATED = {
  name: 'sb-test-auth-token',
  value: 'rotated-refresh-token',
  options: { path: '/', httpOnly: true },
};

describe('middleware — refreshed auth cookies survive redirects', () => {
  it('carries the rotated token when redirecting a signed-in user off /login', async () => {
    mockUser = { id: 'user-1' };
    refreshedCookies = [ROTATED];

    const res = await middleware(new NextRequest('https://app.test/login'));

    // Redirect to /dashboard…
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/dashboard');
    // …and the rotated cookie MUST ride along, otherwise the browser keeps
    // replaying the now-consumed refresh token and the session wedges until
    // the user manually clears cookies.
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
  });

  it('carries the rotated token when redirecting an unauth user to /login', async () => {
    mockUser = null;
    // Even on the logged-out path getUser() may emit cookie writes (e.g.
    // clearing a dead session); those must not be dropped on the redirect.
    refreshedCookies = [{ ...ROTATED, value: 'cleared' }];

    const res = await middleware(new NextRequest('https://app.test/dashboard'));

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/login');
    expect(res.cookies.get(ROTATED.name)?.value).toBe('cleared');
  });

  it('redirects a signed-in user with an invite token to /join/<token>', async () => {
    mockUser = { id: 'user-1' };
    refreshedCookies = [ROTATED];

    const res = await middleware(
      new NextRequest('https://app.test/login?invite=abc123')
    );

    expect(res.headers.get('location')).toContain('/join/abc123');
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
  });

  it('passes through (no redirect) for a signed-in user on a protected page and caches HMAC-signed subscription status', async () => {
    mockUser = { id: 'user-1' };
    refreshedCookies = [ROTATED];

    const res = await middleware(new NextRequest('https://app.test/dashboard'));

    // No redirect — the normal NextResponse.next() already carries cookies.
    expect(res.headers.get('location')).toBeNull();
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
    const subCookie = res.cookies.get(SUB_CHECK_COOKIE_NAME)?.value;
    expect(subCookie).toMatch(/^user-1:active:\d+:[a-f0-9]{64}$/);
  });

  it('bypasses database query when fresh signed wacrm_sub_check cookie is present', async () => {
    mockUser = { id: 'user-1' };
    refreshedCookies = [ROTATED];

    const signed = await signSubCheckCookie({
      userId: 'user-1',
      status: 'active',
    });

    const req = new NextRequest('https://app.test/dashboard', {
      headers: {
        cookie: `${SUB_CHECK_COOKIE_NAME}=${signed}`,
      },
    });

    const res = await middleware(req);

    expect(res.headers.get('location')).toBeNull();
    expect(accountQueryCount).toBe(0);
  });

  it('rejects unsigned, tampered, or future-dated wacrm_sub_check cookies and falls back to DB', async () => {
    mockUser = { id: 'user-1' };
    mockSubscriptionStatus = 'paused';
    refreshedCookies = [ROTATED];

    // Unsigned legacy cookie
    const resUnsigned = await middleware(
      new NextRequest('https://app.test/dashboard', {
        headers: {
          cookie: `${SUB_CHECK_COOKIE_NAME}=user-1:active:${Date.now()}`,
        },
      })
    );
    expect(resUnsigned.status).toBe(307);
    expect(resUnsigned.headers.get('location')).toContain('/billing');
    expect(resUnsigned.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);

    // Future-dated signed cookie
    const futureSigned = await signSubCheckCookie({
      userId: 'user-1',
      status: 'active',
      now: Date.now() + 60_000,
    });
    const resFuture = await middleware(
      new NextRequest('https://app.test/dashboard', {
        headers: {
          cookie: `${SUB_CHECK_COOKIE_NAME}=${futureSigned}`,
        },
      })
    );
    expect(resFuture.status).toBe(307);
    expect(resFuture.headers.get('location')).toContain('/billing');
    expect(accountQueryCount).toBe(2);
  });

  it('redirects paused accounts to /billing and preserves refreshed auth cookies', async () => {
    mockUser = { id: 'user-1' };
    mockSubscriptionStatus = 'paused';
    refreshedCookies = [ROTATED];

    const res = await middleware(new NextRequest('https://app.test/dashboard'));

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/billing');
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
    expect(res.cookies.get(SUB_CHECK_COOKIE_NAME)?.value).toBe('');
  });

  it('redirects expired trialing accounts to /billing and preserves refreshed auth cookies', async () => {
    mockUser = { id: 'user-1' };
    mockSubscriptionStatus = 'trialing';
    mockCurrentPeriodEnd = new Date(Date.now() - 60_000).toISOString();
    refreshedCookies = [ROTATED];

    const res = await middleware(new NextRequest('https://app.test/dashboard'));

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/billing');
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
    expect(res.cookies.get(SUB_CHECK_COOKIE_NAME)?.value).toBe('');
  });

  it('allows active trialing accounts before current_period_end', async () => {
    mockUser = { id: 'user-1' };
    mockSubscriptionStatus = 'trialing';
    mockCurrentPeriodEnd = new Date(Date.now() + 86_400_000).toISOString();

    const res = await middleware(new NextRequest('https://app.test/dashboard'));

    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
  });

  it('does not redirect to /login when transient authError occurs but auth cookie is present', async () => {
    mockUser = null;
    mockAuthError = {
      message: 'Lock was released because another request stole it',
    };

    const req = new NextRequest('https://app.test/settings', {
      headers: {
        cookie: 'sb-test-auth-token=some-session-cookie',
      },
    });

    const res = await middleware(req);

    // Must not redirect to /login
    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
  });

  it('redirects unauthenticated users on /social-media to /login', async () => {
    mockUser = null;

    const res = await middleware(
      new NextRequest('https://app.test/social-media')
    );

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/login');
  });

  it('preserves ?next=/super-admin when redirecting unauthenticated users off /super-admin', async () => {
    mockUser = null;
    refreshedCookies = [ROTATED];

    const res = await middleware(
      new NextRequest('https://app.test/super-admin?tab=queues')
    );

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain(
      '/login?next=%2Fsuper-admin%3Ftab%3Dqueues'
    );
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
  });

  it('redirects already signed-in users on /login?next=/super-admin to /super-admin', async () => {
    mockUser = { id: 'user-1' };
    refreshedCookies = [ROTATED];

    const res = await middleware(
      new NextRequest('https://app.test/login?next=%2Fsuper-admin')
    );

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://app.test/super-admin');
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
  });

  it('ignores unsafe external ?next= on /login and redirects to /dashboard', async () => {
    mockUser = { id: 'user-1' };

    const res = await middleware(
      new NextRequest('https://app.test/login?next=https://evil.example')
    );

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://app.test/dashboard');
  });

  it('preserves ?next=<pathname+search> when redirecting unauthenticated users off protected paths', async () => {
    mockUser = null;
    refreshedCookies = [ROTATED];

    const res = await middleware(
      new NextRequest('https://app.test/contacts?tag=vip&q=rahul')
    );

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'https://app.test/login?next=%2Fcontacts%3Ftag%3Dvip%26q%3Drahul'
    );
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
  });

  it('carries refreshed cookies on prefetch 204 responses', async () => {
    mockUser = null;
    refreshedCookies = [ROTATED];

    const res = await middleware(
      new NextRequest('https://app.test/contacts', {
        headers: { 'next-router-prefetch': '1' },
      })
    );

    expect(res.status).toBe(204);
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
  });

  it('redirects signed-in users on /signup?next= to safeNext destination', async () => {
    mockUser = { id: 'user-1' };

    const res = await middleware(
      new NextRequest(
        'https://app.test/signup?next=%2Fsettings%3Ftab%3Dbilling'
      )
    );

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'https://app.test/settings?tab=billing'
    );
  });

  it('does not set Secure flag on wacrm_sub_check cookie over HTTP LAN requests', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    mockUser = { id: 'user-1' };

    const res = await middleware(
      new NextRequest('http://192.168.1.25:3000/dashboard')
    );

    const cookie = res.cookies.get(SUB_CHECK_COOKIE_NAME);
    expect(cookie?.value).toBeTruthy();
    expect(cookie?.secure).toBe(false);
    vi.unstubAllEnvs();
  });

  it('allows blocked accounts to reach /settings?tab=billing&billing=success so Stripe return can sync', async () => {
    mockUser = { id: 'user-1' };
    mockSubscriptionStatus = 'canceled';
    refreshedCookies = [ROTATED];

    const res = await middleware(
      new NextRequest(
        'https://app.test/settings?tab=billing&billing=success&session_id=cs_test_123'
      )
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
  });

  it('sets Cache-Control private, no-store on middleware auth redirects', async () => {
    mockUser = null;
    const res = await middleware(
      new NextRequest('https://app.test/super-admin')
    );

    expect(res.status).toBe(307);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
  });

  it('lets /api/super-admin/* proceed to route handler guard on transient authError with auth cookie', async () => {
    mockUser = null;
    mockAuthError = { message: 'fetch failed' };

    const res = await middleware(
      new NextRequest('https://app.test/api/super-admin/queues', {
        headers: {
          cookie: 'sb-test-auth-token=some-session-cookie',
        },
      })
    );

    expect(res.status).toBe(200);
  });
});
