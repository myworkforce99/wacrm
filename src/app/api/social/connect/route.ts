import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { canConnectSocialAccount } from '@/lib/auth/roles';
import { PlanGateError } from '@/lib/billing/entitlements';
import {
  getLivePlanDefinition,
  requireLiveFeature,
} from '@/lib/billing/catalog';
import { META_OAUTH_DIALOG_BASE } from '@/lib/meta/constants';
import { createClient } from '@/lib/supabase/server';
import { getRequestOrigin, isHttpsRequest } from '@/lib/http/origin';
import {
  createSocialOAuthState,
  isSocialOAuthPlatform,
  SOCIAL_OAUTH_STATE_COOKIE,
} from '@/lib/social/oauth-state';

function buildSocialErrorResponse(params: {
  request: NextRequest;
  isBrowserNav: boolean;
  targetPath: string;
  code: string;
  jsonBody: Record<string, unknown>;
  status: number;
}): NextResponse {
  if (params.isBrowserNav) {
    const origin = getRequestOrigin(params.request);
    const redirectUrl = new URL(`${origin}${params.targetPath}`);
    redirectUrl.searchParams.set('social_error', params.code);
    return NextResponse.redirect(redirectUrl.toString());
  }
  return NextResponse.json(params.jsonBody, { status: params.status });
}

export async function GET(request: NextRequest) {
  const rawPlatform =
    request.nextUrl.searchParams.get('platform') ?? 'instagram';
  const targetPath =
    rawPlatform === 'lead_ads' ? '/integrations' : '/social-media';
  const acceptHeader = request.headers.get('accept') ?? '';
  const isBrowserNav =
    acceptHeader.includes('text/html') &&
    request.nextUrl.searchParams.get('mode') !== 'json';

  try {
    const { userId, accountId, role, account } = await getCurrentAccount();
    if (!canConnectSocialAccount(role)) {
      return buildSocialErrorResponse({
        request,
        isBrowserNav,
        targetPath,
        code: 'forbidden',
        jsonBody: { error: 'FORBIDDEN' },
        status: 403,
      });
    }

    await requireLiveFeature(account, 'social_media');

    if (!isSocialOAuthPlatform(rawPlatform)) {
      return buildSocialErrorResponse({
        request,
        isBrowserNav,
        targetPath,
        code: 'invalid_platform',
        jsonBody: { error: 'Invalid platform' },
        status: 400,
      });
    }
    const platform = rawPlatform;

    const dbPlatform = platform === 'lead_ads' ? 'facebook' : platform;
    const maxSocialAccounts = (await getLivePlanDefinition(account?.plan_tier))
      .maxSocialAccounts;
    const supabase = await createClient();
    const { data: activeSocial } = await supabase
      .from('social_accounts')
      .select('platform')
      .eq('account_id', accountId)
      .eq('is_active', true);

    const activeRows = activeSocial ?? [];
    const alreadyConnected = activeRows.some(
      (row) => row.platform === dbPlatform
    );
    if (!alreadyConnected && activeRows.length >= maxSocialAccounts) {
      return buildSocialErrorResponse({
        request,
        isBrowserNav,
        targetPath,
        code: 'social_account_limit_reached',
        jsonBody: {
          error: `Your plan allows up to ${maxSocialAccounts} connected social accounts.`,
          code: 'social_account_limit_reached',
          limit: maxSocialAccounts,
        },
        status: 403,
      });
    }

    const metaAppId =
      process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID;
    if (!metaAppId) {
      return buildSocialErrorResponse({
        request,
        isBrowserNav,
        targetPath,
        code: 'meta_app_not_configured',
        jsonBody: { error: 'META_APP_ID is not configured' },
        status: 500,
      });
    }

    const siteUrl = getRequestOrigin(request);
    const redirectUri = `${siteUrl}/api/social/callback`;

    const scopes =
      platform === 'instagram'
        ? 'instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement,business_management'
        : platform === 'lead_ads'
          ? 'leads_retrieval,pages_show_list,pages_read_engagement,pages_manage_metadata,business_management'
          : 'pages_show_list,pages_read_engagement,pages_manage_posts,business_management';

    const socialConfigId =
      process.env.NEXT_PUBLIC_META_SOCIAL_CONFIG_ID ||
      process.env.META_SOCIAL_CONFIG_ID;

    let state: string;
    let nonce: string;
    try {
      ({ state, nonce } = createSocialOAuthState({
        platform,
        userId,
        accountId,
      }));
    } catch {
      return buildSocialErrorResponse({
        request,
        isBrowserNav,
        targetPath,
        code: 'oauth_state_not_configured',
        jsonBody: { error: 'OAuth state signing is not configured' },
        status: 500,
      });
    }

    const url = new URL(META_OAUTH_DIALOG_BASE);
    url.searchParams.set('client_id', metaAppId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', state);
    // Callback exchanges ?code=... server-side; Facebook Login for Business
    // rejects the default implicit response_type=token when config_id is set.
    url.searchParams.set('response_type', 'code');

    if (socialConfigId) {
      url.searchParams.set('config_id', socialConfigId);
    } else {
      url.searchParams.set('scope', scopes);
      url.searchParams.set('auth_type', 'rerequest');
    }

    const response = NextResponse.redirect(url.toString());
    response.cookies.set(SOCIAL_OAUTH_STATE_COOKIE, nonce, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttpsRequest(request),
      path: '/api/social/callback',
      maxAge: 600,
    });
    return response;
  } catch (err) {
    if (err instanceof PlanGateError) {
      if (isBrowserNav) {
        const origin = getRequestOrigin(request);
        const redirectUrl = new URL(`${origin}${targetPath}`);
        redirectUrl.searchParams.set('social_error', err.code);
        return NextResponse.redirect(redirectUrl.toString());
      }
      return toErrorResponse(err);
    }
    return buildSocialErrorResponse({
      request,
      isBrowserNav,
      targetPath,
      code: 'unauthorized',
      jsonBody: { error: err instanceof Error ? err.message : 'Unauthorized' },
      status: 401,
    });
  }
}
