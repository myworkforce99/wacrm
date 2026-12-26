import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  SUB_CHECK_COOKIE_NAME,
  SUB_CHECK_TTL_MS,
  isSubscriptionBlocked,
  signSubCheckCookie,
  verifySubCheckCookie,
} from '@/lib/billing/sub-cookie';
import { isSuperAdminEmail } from '@/lib/auth/super-admin-edge';
import { isHttpsRequest } from '@/lib/http/origin';

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (
    authError &&
    request.cookies.getAll().some((c) => c.name.includes('-auth-token'))
  ) {
    console.warn(
      '[middleware] getUser returned error with auth cookie present:',
      authError.message
    );
  }

  // getUser() transparently refreshes an expired access token, which
  // ROTATES the refresh token and writes the new cookies onto
  // `supabaseResponse` via setAll() above. Any response we return in
  // place of `supabaseResponse` (every redirect / JSON branch below)
  // is a fresh object that does NOT carry those Set-Cookie headers, so
  // the rotated token never reaches the browser. The next request then
  // replays the old, now-consumed refresh token, the refresh fails, and
  // the session wedges — the user gets a broken reload after idling and
  // can only recover by manually clearing cookies (issue #288). Copy the
  // refreshed cookies onto whatever response we hand back to fix that.
  const withRefreshedCookies = <T extends NextResponse>(response: T): T => {
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      response.cookies.set(cookie);
    });
    if (response.status >= 300 && response.status < 400) {
      response.headers.set('Cache-Control', 'private, no-store');
    }
    return response;
  };

  const safeNextPath = (raw: string | null): string | null => {
    if (!raw) return null;
    if (!raw.startsWith('/') || raw.startsWith('//')) return null;
    return raw;
  };

  // Auth pages - redirect to dashboard (or safe ?next= destination) if already logged in.
  // Exception: when an invite token is in the query string we
  // send the already-signed-in user to /join/<token> instead so
  // they can accept the invitation in one click. Without this,
  // a forwarded invite link to someone who's already signed in
  // would silently drop them on /dashboard.
  if (
    user &&
    (request.nextUrl.pathname === '/login' ||
      request.nextUrl.pathname === '/signup' ||
      request.nextUrl.pathname === '/forgot-password')
  ) {
    const url = request.nextUrl.clone();
    const inviteToken = request.nextUrl.searchParams.get('invite');
    const nextDest = safeNextPath(request.nextUrl.searchParams.get('next'));
    if (
      inviteToken &&
      (request.nextUrl.pathname === '/login' ||
        request.nextUrl.pathname === '/signup')
    ) {
      url.pathname = `/join/${encodeURIComponent(inviteToken)}`;
      url.search = '';
    } else if (nextDest) {
      const parsed = new URL(nextDest, request.url);
      url.pathname = parsed.pathname;
      url.search = parsed.search;
    } else {
      url.pathname = '/dashboard';
      url.search = '';
    }
    return withRefreshedCookies(NextResponse.redirect(url));
  }

  // Protected pages - redirect to login if not authenticated
  // All dashboard routes that require (a) authentication and (b) an active
  // subscription. Add any new dashboard route here when it is created so it
  // automatically gets both the auth redirect and the billing gate.
  // NOTE: /billing itself must be in this list for the auth redirect to fire
  // on unauthenticated users trying to directly access /billing.
  const protectedPaths = [
    '/dashboard',
    '/inbox',
    '/contacts',
    '/pipelines',
    '/broadcasts',
    '/automations',
    '/settings',
    '/billing',
    '/integrations',
    '/site-visits',
    '/properties',
    '/flows',
    '/team',
    '/agents',
    '/notifications',
    '/social-media',
  ];
  const isPrefetch =
    request.headers.get('next-router-prefetch') === '1' ||
    request.headers.get('purpose') === 'prefetch';

  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.includes('-auth-token'));

  if (
    !user &&
    protectedPaths.some((path) => request.nextUrl.pathname.startsWith(path))
  ) {
    // Never poison Next.js router cache with a redirect to /login on prefetch
    if (isPrefetch) {
      return withRefreshedCookies(new NextResponse(null, { status: 204 }));
    }

    // If an auth cookie is present but getUser() failed (transient network error
    // to Supabase, token refresh race condition, etc.), do NOT redirect to /login.
    // That prevents the disruptive bug where navigating routes bounces the user
    // to /login and refreshing restores their page. Instead, let the request
    // pass through so client-side AuthProvider can refresh or gracefully handle it.
    if (hasAuthCookie && authError) {
      console.warn(
        '[middleware] transient auth error with auth cookie present; letting request proceed:',
        authError.message
      );
      return withRefreshedCookies(supabaseResponse);
    }

    const url = request.nextUrl.clone();
    const target = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(target)}`;
    return withRefreshedCookies(NextResponse.redirect(url));
  }

  // Billing gate - redirect to /billing if account is past_due, canceled, or paused.
  // Cached in an HMAC-signed HTTP-only cookie for 5 minutes to avoid two database
  // queries (profiles then accounts) on every single page navigation.
  // Allow Stripe Checkout return (`/settings?tab=billing&billing=success`) through
  // so BillingTab can reconcile via `/api/billing/sync` before the webhook lands.
  const isStripeCheckoutReturn =
    request.nextUrl.pathname === '/settings' &&
    request.nextUrl.searchParams.get('tab') === 'billing' &&
    request.nextUrl.searchParams.get('billing') === 'success';

  if (
    user &&
    !request.nextUrl.pathname.startsWith('/billing') &&
    !isStripeCheckoutReturn &&
    protectedPaths.some((path) => request.nextUrl.pathname.startsWith(path))
  ) {
    const subCookie = request.cookies.get(SUB_CHECK_COOKIE_NAME)?.value;
    let cachedActive = false;

    if (subCookie) {
      const verified = await verifySubCheckCookie({
        cookieValue: subCookie,
        expectedUserId: user.id,
      });
      if (verified.valid && !isSubscriptionBlocked(verified.status, null)) {
        cachedActive = true;
      }
    }

    if (!cachedActive) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('account_id')
        .eq('user_id', user.id)
        .single();

      if (profile?.account_id) {
        const { data: account } = await supabase
          .from('accounts')
          .select('subscription_status, current_period_end')
          .eq('id', profile.account_id)
          .single();

        const status = account?.subscription_status || 'active';
        const periodEnd = account?.current_period_end ?? null;
        if (isSubscriptionBlocked(status, periodEnd)) {
          const url = request.nextUrl.clone();
          url.pathname = '/billing';
          const redirectResp = NextResponse.redirect(url);
          redirectResp.cookies.delete(SUB_CHECK_COOKIE_NAME);
          return withRefreshedCookies(redirectResp);
        }

        // Skip caching if a trial expires within the 5-minute cookie TTL
        // so expiry takes effect immediately at `current_period_end`.
        const trialExpiresSoon =
          status === 'trialing' &&
          periodEnd !== null &&
          Number.isFinite(Date.parse(periodEnd)) &&
          Date.parse(periodEnd) - Date.now() <= SUB_CHECK_TTL_MS;

        if (!trialExpiresSoon) {
          // Cache the active subscription status for 60 seconds so operator
          // suspensions take effect promptly while cutting DB overhead.
          const signedCookie = await signSubCheckCookie({
            userId: user.id,
            status,
          });
          if (signedCookie) {
            supabaseResponse.cookies.set(SUB_CHECK_COOKIE_NAME, signedCookie, {
              path: '/',
              httpOnly: true,
              sameSite: 'lax',
              secure: isHttpsRequest(request),
              maxAge: 60,
            });
          }
        }
      }
    }
  }

  const isSuperAdminPage =
    request.nextUrl.pathname === '/super-admin' ||
    request.nextUrl.pathname.startsWith('/super-admin/');
  const isSuperAdminApi =
    request.nextUrl.pathname.startsWith('/api/super-admin');

  if (isSuperAdminPage || isSuperAdminApi) {
    if (!user) {
      if (hasAuthCookie && authError) {
        console.warn(
          `[middleware] transient auth error on ${request.nextUrl.pathname} with auth cookie present; letting request proceed:`,
          authError.message
        );
        return withRefreshedCookies(supabaseResponse);
      }
      if (isSuperAdminApi) {
        return withRefreshedCookies(
          NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        );
      }
      if (isPrefetch) {
        return withRefreshedCookies(new NextResponse(null, { status: 204 }));
      }
      const url = request.nextUrl.clone();
      const target = `${request.nextUrl.pathname}${request.nextUrl.search}`;
      url.pathname = '/login';
      url.search = `?next=${encodeURIComponent(target)}`;
      return withRefreshedCookies(NextResponse.redirect(url));
    }

    let allowed = isSuperAdminEmail(user.email, user.email_confirmed_at);
    if (!allowed) {
      const { data: adminRow } = await supabase
        .from('platform_admins')
        .select('user_id')
        .eq('user_id', user.id)
        .maybeSingle();
      allowed = Boolean(adminRow?.user_id);
    }

    if (!allowed) {
      if (isSuperAdminApi) {
        return withRefreshedCookies(
          NextResponse.json({ error: 'Forbidden' }, { status: 403 })
        );
      }
      const url = request.nextUrl.clone();
      url.pathname = '/dashboard';
      url.search = '';
      return withRefreshedCookies(NextResponse.redirect(url));
    }

    return withRefreshedCookies(supabaseResponse);
  }

  // API routes that need auth (not webhooks)
  if (
    !user &&
    request.nextUrl.pathname.startsWith('/api/') &&
    !request.nextUrl.pathname.includes('/webhook') &&
    // Public routes that don't need auth
    !request.nextUrl.pathname.startsWith('/api/billing/webhook') &&
    !request.nextUrl.pathname.startsWith('/api/webhooks/inbound-email')
  ) {
    // Keep original check for whatsapp API routes specifically if needed,
    // but the original code was only for /api/whatsapp/. Let's match the original.
    if (request.nextUrl.pathname.startsWith('/api/whatsapp/')) {
      return withRefreshedCookies(
        NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      );
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
