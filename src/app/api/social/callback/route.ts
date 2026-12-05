import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAccount } from '@/lib/auth/account';
import { canConnectSocialAccount } from '@/lib/auth/roles';
import { createClient } from '@/lib/supabase/server';
import { encryptToken } from '@/lib/social/encryption';
import { META_SOCIAL_GRAPH_BASE } from '@/lib/meta/constants';
import { subscribePageToLeadgen } from '@/lib/social/meta-api';
import {
  SOCIAL_OAUTH_STATE_COOKIE,
  verifySocialOAuthState,
} from '@/lib/social/oauth-state';

function redirectClearingOAuthCookie(targetUrl: string): NextResponse {
  const response = NextResponse.redirect(targetUrl);
  response.cookies.set(SOCIAL_OAUTH_STATE_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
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
  const metaAppId =
    process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID || '';
  const metaAppSecret = process.env.META_APP_SECRET || '';
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin
  ).replace(/\/+$/, '');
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
        `${siteUrl}${errorBasePath}?error=forbidden`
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
        `${siteUrl}${errorBasePath}?error=invalid_state`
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
        `${siteUrl}${errorBasePath}?error=oauth_cancelled`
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
        `${siteUrl}${errorBasePath}?error=token_exchange_failed`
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

    let platformUserId: string;
    let displayName: string;
    let avatarUrl: string | null = null;
    let tokenToPersist: string = resolvedAccessToken;
    const accessToken: string = resolvedAccessToken;
    const dbPlatform = isLeadAds ? 'facebook' : platform;

    const pages = await fetchMetaPages(accessToken);

    if (platform === 'instagram') {
      let igAccountId: string | null = null;
      let igLookupToken = accessToken;

      for (const page of pages) {
        const inlineIg =
          page.instagram_business_account ?? page.connected_instagram_account;
        if (inlineIg?.id) {
          igAccountId = inlineIg.id;
          igLookupToken = page.access_token || accessToken;
          break;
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
          igAccountId = linkedIg.id;
          igLookupToken = pageToken;
          break;
        }

        const pageIgEdgeRes = await fetch(
          `${META_SOCIAL_GRAPH_BASE}/${encodeURIComponent(page.id)}/instagram_accounts?fields=id,username,profile_pic&access_token=${encodeURIComponent(pageToken)}`
        );
        const pageIgEdgeData = (await pageIgEdgeRes.json()) as {
          data?: Array<{ id: string }>;
        };
        if (pageIgEdgeData.data?.[0]?.id) {
          igAccountId = pageIgEdgeData.data[0].id;
          igLookupToken = pageToken;
          break;
        }
      }

      // Fallback for BISU tokens where Instagram accounts are assigned directly
      if (!igAccountId) {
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
        const assignedIg = assignedIgData.data?.[0];
        if (assignedIg?.id) {
          igAccountId = assignedIg.id;
        }
      }

      // Fallback for Business Portfolio-owned Instagram accounts when the
      // Page <-> IG link is not surfaced on /me/accounts.
      if (!igAccountId) {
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
        const bizIg = (bizIgData.data ?? [])
          .flatMap((b) => b.owned_instagram_accounts?.data ?? [])
          .find((ig) => Boolean(ig?.id));
        if (bizIg?.id) {
          igAccountId = bizIg.id;
          igLookupToken = accessToken;
        }
      }

      if (!igAccountId) {
        console.warn('[social/callback] No Instagram account found on pages:', {
          pageCount: pages.length,
          pages: pages.map((p) => ({ id: p.id, name: p.name })),
        });
        return redirectClearingOAuthCookie(
          `${siteUrl}/social-media?error=${pages.length === 0 ? 'no_page_found' : 'no_ig_account'}`
        );
      }

      const igDetailRes = await fetch(
        `${META_SOCIAL_GRAPH_BASE}/${encodeURIComponent(igAccountId)}?fields=name,username,profile_picture_url&access_token=${encodeURIComponent(igLookupToken)}`
      );
      const igDetail = (await igDetailRes.json()) as {
        name?: string;
        username?: string;
        profile_picture_url?: string;
      };
      platformUserId = igAccountId;
      displayName =
        igDetail.name ??
        (igDetail.username ? `@${igDetail.username}` : '@instagram_account');
      avatarUrl = igDetail.profile_picture_url ?? null;
    } else {
      const page = pages[0];
      if (!page) {
        return redirectClearingOAuthCookie(
          `${siteUrl}${errorBasePath}?error=no_page_found`
        );
      }
      platformUserId = page.id;
      displayName = page.name ?? 'Facebook Page';
      if (page.access_token) {
        tokenToPersist = page.access_token;
      }

      if (isLeadAds && page.access_token) {
        const subResult = await subscribePageToLeadgen({
          pageId: page.id,
          pageAccessToken: page.access_token,
        });
        if (!subResult.success) {
          console.error(
            '[social/callback] Leadgen webhook subscribe failed:',
            subResult.error
          );
          return redirectClearingOAuthCookie(
            `${siteUrl}/integrations?error=leadgen_subscribe_failed`
          );
        }
      }
    }

    const tokenEncrypted = encryptToken(tokenToPersist);
    const tokenExpiresAt = resolvedExpiresIn
      ? new Date(Date.now() + resolvedExpiresIn * 1000).toISOString()
      : null;

    const db = await createClient();
    const { error } = await db.from('social_accounts').upsert(
      {
        account_id: accountId,
        platform: dbPlatform,
        display_name: displayName,
        platform_user_id: platformUserId,
        access_token_enc: tokenEncrypted,
        token_expires_at: tokenExpiresAt,
        avatar_url: avatarUrl,
        is_active: true,
      },
      { onConflict: 'account_id,platform', ignoreDuplicates: false }
    );

    if (error) {
      console.error('[social/callback] DB save failed:', error);
      return redirectClearingOAuthCookie(
        `${siteUrl}${errorBasePath}?error=db_save_failed`
      );
    }

    if (isLeadAds) {
      const { data: acc } = await db
        .from('accounts')
        .select('portal_connections')
        .eq('id', accountId)
        .maybeSingle();
      const currentConns =
        (acc?.portal_connections as Record<string, Record<string, unknown>>) ||
        {};
      await db
        .from('accounts')
        .update({
          portal_connections: {
            ...currentConns,
            MetaLeadAds: {
              ...(currentConns.MetaLeadAds || {}),
              connected: true,
              connected_at: new Date().toISOString(),
              page_id: platformUserId,
              page_name: displayName,
            },
          },
        })
        .eq('id', accountId);

      return redirectClearingOAuthCookie(
        `${siteUrl}/integrations?connected=MetaLeadAds`
      );
    }

    return redirectClearingOAuthCookie(
      `${siteUrl}/social-media?connected=${platform}`
    );
  } catch (err) {
    console.error('[social/callback] Unexpected error:', err);
    return redirectClearingOAuthCookie(
      `${siteUrl}${errorBasePath}?error=unexpected_error`
    );
  }
}
