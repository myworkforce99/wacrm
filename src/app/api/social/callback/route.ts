import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAccount } from '@/lib/auth/account';
import { canConnectSocialAccount } from '@/lib/auth/roles';
import { createClient } from '@/lib/supabase/server';
import { META_SOCIAL_GRAPH_BASE } from '@/lib/meta/constants';
import { getRequestOrigin, isHttpsRequest } from '@/lib/http/origin';
import { getPlatformMetaConfig } from '@/lib/platform/config';
import {
  SOCIAL_OAUTH_STATE_COOKIE,
  verifySocialOAuthState,
} from '@/lib/social/oauth-state';
import {
  persistConnectedSocialAccount,
  savePendingPageSelection,
  SOCIAL_OAUTH_PENDING_PAGES_COOKIE,
  SOCIAL_OAUTH_PENDING_PAGES_TTL_MS,
  type PendingPageCandidate,
} from '@/lib/social/oauth-page-selection';

function redirectClearingOAuthCookie(
  targetUrl: string,
  request: NextRequest
): NextResponse {
  const response = NextResponse.redirect(targetUrl);
  response.cookies.set(SOCIAL_OAUTH_STATE_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(request),
    path: '/api/social/callback',
    maxAge: 0,
  });
  return response;
}

interface MetaPageEntry {
  id: string;
  name?: string;
  access_token?: string;
  instagram_business_account?: { id: string };
  connected_instagram_account?: { id: string };
}

async function fetchMetaPages(accessToken: string): Promise<MetaPageEntry[]> {
  const encodedToken = encodeURIComponent(accessToken);
  const fields =
    'id,name,access_token,instagram_business_account,connected_instagram_account';

  const meRes = await fetch(
    `${META_SOCIAL_GRAPH_BASE}/me/accounts?fields=${fields}&access_token=${encodedToken}`
  );
  const meData = (await meRes.json()) as {
    data?: MetaPageEntry[];
    error?: { message?: string };
  };
  if (meData.error) {
    console.error('[social/callback] /me/accounts error:', meData.error);
  }
  if (meData.data && meData.data.length > 0) {
    return meData.data;
  }

  // Business Integration System User (BISU) tokens from Facebook Login
  // for Business expose pages via /me/assigned_pages rather than /me/accounts.
  const assignedRes = await fetch(
    `${META_SOCIAL_GRAPH_BASE}/me/assigned_pages?fields=${fields}&access_token=${encodedToken}`
  );
  const assignedData = (await assignedRes.json()) as {
    data?: MetaPageEntry[];
    error?: { message?: string };
  };
  if (assignedData.error) {
    console.error(
      '[social/callback] /me/assigned_pages error:',
      assignedData.error
    );
  }
  if (assignedData.data && assignedData.data.length > 0) {
    return assignedData.data;
  }

  // Pages owned by a Meta Business Portfolio may appear under /me/businesses
  // when not directly surfaced in /me/accounts.
  const bizRes = await fetch(
    `${META_SOCIAL_GRAPH_BASE}/me/businesses?fields=id,name,owned_pages{${fields}},client_pages{${fields}}&access_token=${encodedToken}`
  );
  const bizData = (await bizRes.json()) as {
    data?: Array<{
      owned_pages?: { data?: MetaPageEntry[] };
      client_pages?: { data?: MetaPageEntry[] };
    }>;
    error?: { message?: string };
  };
  if (bizData.error) {
    console.error('[social/callback] /me/businesses error:', bizData.error);
  }
  const bizPages = (bizData.data ?? []).flatMap((biz) => [
    ...(biz.owned_pages?.data ?? []),
    ...(biz.client_pages?.data ?? []),
  ]);
  if (bizPages.length > 0) {
    return bizPages;
  }

  // Diagnostic: log granted/declined permissions (non-sensitive) when no pages are found
  try {
    const permsRes = await fetch(
      `${META_SOCIAL_GRAPH_BASE}/me/permissions?access_token=${encodedToken}`
    );
    const permsData = (await permsRes.json()) as {
      data?: Array<{ permission: string; status: string }>;
    };
    console.warn(
      '[social/callback] No pages found; token permissions:',
      permsData.data ?? permsData
    );
  } catch {
    // Non-fatal diagnostic
  }

  return [];
}

export async function GET(request: NextRequest) {
  const metaConfig = await getPlatformMetaConfig();
  const metaAppId = metaConfig.appId || '';
  const metaAppSecret = metaConfig.appSecretRaw || '';
  const siteUrl = getRequestOrigin(request);
  const redirectUri = `${siteUrl}/api/social/callback`;

  const code = request.nextUrl.searchParams.get('code');
  const rawState = request.nextUrl.searchParams.get('state');
  const cookieNonce = request.cookies.get(SOCIAL_OAUTH_STATE_COOKIE)?.value;
  const oauthError = request.nextUrl.searchParams.get('error');
  const oauthErrorReason = request.nextUrl.searchParams.get('error_reason');
  const oauthErrorDesc = request.nextUrl.searchParams.get('error_description');

  let errorBasePath = '/social-media';

  try {
    const { userId, accountId, role } = await getCurrentAccount();
    if (!canConnectSocialAccount(role)) {
      return redirectClearingOAuthCookie(
        `${siteUrl}${errorBasePath}?error=forbidden`,
        request
      );
    }

    const verifiedState = verifySocialOAuthState({
      rawState,
      cookieNonce,
      userId,
      accountId,
    });
    if (!verifiedState.valid) {
      console.warn('[social/callback] Invalid or missing OAuth CSRF state');
      return redirectClearingOAuthCookie(
        `${siteUrl}${errorBasePath}?error=invalid_state`,
        request
      );
    }

    const platform = verifiedState.platform;
    const isLeadAds = platform === 'lead_ads';
    errorBasePath = isLeadAds ? '/integrations' : '/social-media';

    if (oauthError || !code) {
      if (oauthError) {
        console.error('[social/callback] OAuth error from Meta:', {
          oauthError,
          oauthErrorReason,
          oauthErrorDesc,
        });
      }
      return redirectClearingOAuthCookie(
        `${siteUrl}${errorBasePath}?error=oauth_cancelled`,
        request
      );
    }

    // Exchange authorization code for access token
    const tokenRes = await fetch(
      `${META_SOCIAL_GRAPH_BASE}/oauth/access_token?client_id=${encodeURIComponent(
        metaAppId
      )}&client_secret=${encodeURIComponent(
        metaAppSecret
      )}&redirect_uri=${encodeURIComponent(
        redirectUri
      )}&code=${encodeURIComponent(code)}`
    );
    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: { message?: string };
    };

    if (!tokenData.access_token) {
      console.error(
        '[social/callback] Token exchange failed:',
        tokenData.error ?? tokenData
      );
      return redirectClearingOAuthCookie(
        `${siteUrl}${errorBasePath}?error=token_exchange_failed`,
        request
      );
    }

    // Standard OAuth /oauth/access_token returns a short-lived (~1-2h) User
    // token when expires_in is present. Exchange it for a 60-day long-lived
    // token so Instagram connections stay valid and derived Page tokens do not
    // expire. Non-expiring BISU tokens (expires_in omitted) skip this step.
    let resolvedAccessToken = tokenData.access_token;
    let resolvedExpiresIn = tokenData.expires_in;
    if (tokenData.expires_in && tokenData.expires_in < 60 * 60 * 24 * 7) {
      try {
        const longRes = await fetch(
          `${META_SOCIAL_GRAPH_BASE}/oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(
            metaAppId
          )}&client_secret=${encodeURIComponent(
            metaAppSecret
          )}&fb_exchange_token=${encodeURIComponent(tokenData.access_token)}`
        );
        const longData = (await longRes.json()) as {
          access_token?: string;
          expires_in?: number;
        };
        if (longData.access_token) {
          resolvedAccessToken = longData.access_token;
          if (longData.expires_in) {
            resolvedExpiresIn = longData.expires_in;
          }
        }
      } catch (exchangeErr) {
        console.warn(
          '[social/callback] Long-lived token exchange skipped:',
          exchangeErr
        );
      }
    }

    const accessToken: string = resolvedAccessToken;
    const dbPlatform = isLeadAds ? 'facebook' : platform;
    const tokenExpiresAt = resolvedExpiresIn
      ? new Date(Date.now() + resolvedExpiresIn * 1000).toISOString()
      : null;

    const pages = await fetchMetaPages(accessToken);
    let candidates: PendingPageCandidate[] = [];

    if (platform === 'instagram') {
      const igMatches: Array<{ igAccountId: string; lookupToken: string }> = [];
      const seenIgIds = new Set<string>();

      const pushIgMatch = (igAccountId: string, lookupToken: string) => {
        if (seenIgIds.has(igAccountId)) return;
        seenIgIds.add(igAccountId);
        igMatches.push({ igAccountId, lookupToken });
      };

      for (const page of pages) {
        const inlineIg =
          page.instagram_business_account ?? page.connected_instagram_account;
        if (inlineIg?.id) {
          pushIgMatch(inlineIg.id, page.access_token || accessToken);
          continue;
        }
        const pageToken = page.access_token || accessToken;
        const igRes = await fetch(
          `${META_SOCIAL_GRAPH_BASE}/${encodeURIComponent(page.id)}?fields=instagram_business_account,connected_instagram_account&access_token=${encodeURIComponent(pageToken)}`
        );
        const igData = (await igRes.json()) as {
          instagram_business_account?: { id: string };
          connected_instagram_account?: { id: string };
          error?: { message?: string };
        };
        if (igData.error) {
          console.error(
            `[social/callback] /${page.id} IG lookup error:`,
            igData.error
          );
        }
        const linkedIg =
          igData.instagram_business_account ??
          igData.connected_instagram_account;
        if (linkedIg?.id) {
          pushIgMatch(linkedIg.id, pageToken);
          continue;
        }

        const pageIgEdgeRes = await fetch(
          `${META_SOCIAL_GRAPH_BASE}/${encodeURIComponent(page.id)}/instagram_accounts?fields=id,username,profile_pic&access_token=${encodeURIComponent(pageToken)}`
        );
        const pageIgEdgeData = (await pageIgEdgeRes.json()) as {
          data?: Array<{ id: string }>;
        };
        if (pageIgEdgeData.data?.[0]?.id) {
          pushIgMatch(pageIgEdgeData.data[0].id, pageToken);
        }
      }

      // Fallback for BISU tokens where Instagram accounts are assigned directly
      if (igMatches.length === 0) {
        const assignedIgRes = await fetch(
          `${META_SOCIAL_GRAPH_BASE}/me/assigned_instagram_accounts?fields=id,username,profile_pic&access_token=${encodeURIComponent(accessToken)}`
        );
        const assignedIgData = (await assignedIgRes.json()) as {
          data?: Array<{ id: string; username?: string; profile_pic?: string }>;
          error?: { message?: string };
        };
        if (assignedIgData.error) {
          console.error(
            '[social/callback] /me/assigned_instagram_accounts error:',
            assignedIgData.error
          );
        }
        for (const assignedIg of assignedIgData.data ?? []) {
          if (assignedIg?.id) {
            pushIgMatch(assignedIg.id, accessToken);
          }
        }
      }

      // Fallback for Business Portfolio-owned Instagram accounts when the
      // Page <-> IG link is not surfaced on /me/accounts.
      if (igMatches.length === 0) {
        const bizIgRes = await fetch(
          `${META_SOCIAL_GRAPH_BASE}/me/businesses?fields=id,name,owned_instagram_accounts{id,name,username,profile_picture_url}&access_token=${encodeURIComponent(accessToken)}`
        );
        const bizIgData = (await bizIgRes.json()) as {
          data?: Array<{
            owned_instagram_accounts?: { data?: Array<{ id: string }> };
          }>;
          error?: { message?: string };
        };
        if (bizIgData.error) {
          console.error(
            '[social/callback] /me/businesses IG error:',
            bizIgData.error
          );
        }
        for (const biz of bizIgData.data ?? []) {
          for (const ig of biz.owned_instagram_accounts?.data ?? []) {
            if (ig?.id) {
              pushIgMatch(ig.id, accessToken);
            }
          }
        }
      }

      if (igMatches.length === 0) {
        console.warn('[social/callback] No Instagram account found on pages:', {
          pageCount: pages.length,
          pages: pages.map((p) => ({ id: p.id, name: p.name })),
        });
        return redirectClearingOAuthCookie(
          `${siteUrl}/social-media?error=${pages.length === 0 ? 'no_page_found' : 'no_ig_account'}`,
          request
        );
      }

      candidates = await Promise.all(
        igMatches.slice(0, 50).map(async ({ igAccountId, lookupToken }) => {
          const igDetailRes = await fetch(
            `${META_SOCIAL_GRAPH_BASE}/${encodeURIComponent(igAccountId)}?fields=name,username,profile_picture_url&access_token=${encodeURIComponent(lookupToken)}`
          );
          const igDetail = (await igDetailRes.json()) as {
            name?: string;
            username?: string;
            profile_picture_url?: string;
          };
          return {
            id: igAccountId,
            name:
              igDetail.name ??
              (igDetail.username
                ? `@${igDetail.username}`
                : '@instagram_account'),
            accessToken: resolvedAccessToken,
            avatarUrl: igDetail.profile_picture_url ?? null,
          };
        })
      );
    } else {
      if (pages.length === 0) {
        return redirectClearingOAuthCookie(
          `${siteUrl}${errorBasePath}?error=no_page_found`,
          request
        );
      }
      candidates = pages.slice(0, 50).map((page) => ({
        id: page.id,
        name: page.name ?? 'Facebook Page',
        accessToken: page.access_token || resolvedAccessToken,
        avatarUrl: null,
      }));
    }

    if (candidates.length > 1) {
      const cookieToken = await savePendingPageSelection({
        platform,
        dbPlatform: dbPlatform as 'instagram' | 'facebook',
        isLeadAds,
        accountId,
        userId,
        tokenExpiresAt,
        iat: Date.now(),
        candidates,
      });
      const response = redirectClearingOAuthCookie(
        `${siteUrl}${errorBasePath}?select_page=1`,
        request
      );
      response.cookies.set(SOCIAL_OAUTH_PENDING_PAGES_COOKIE, cookieToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isHttpsRequest(request),
        path: '/',
        maxAge: Math.floor(SOCIAL_OAUTH_PENDING_PAGES_TTL_MS / 1000),
      });
      return response;
    }

    const db = await createClient();
    const saveResult = await persistConnectedSocialAccount({
      db,
      accountId,
      dbPlatform: dbPlatform as 'instagram' | 'facebook',
      isLeadAds,
      candidate: candidates[0],
      tokenExpiresAt,
    });

    if (!saveResult.ok) {
      return redirectClearingOAuthCookie(
        `${siteUrl}${errorBasePath}?error=${saveResult.error}`,
        request
      );
    }

    if (isLeadAds) {
      return redirectClearingOAuthCookie(
        `${siteUrl}/integrations?connected=MetaLeadAds`,
        request
      );
    }

    return redirectClearingOAuthCookie(
      `${siteUrl}/social-media?connected=${platform}`,
      request
    );
  } catch (err) {
    console.error('[social/callback] Unexpected error:', err);
    return redirectClearingOAuthCookie(
      `${siteUrl}${errorBasePath}?error=unexpected_error`,
      request
    );
  }
}
