import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { canConnectSocialAccount } from '@/lib/auth/roles';
import {
  getPlanDefinition,
  PlanGateError,
  requireFeature,
} from '@/lib/billing/entitlements';
import { META_OAUTH_DIALOG_BASE } from '@/lib/meta/constants';
import { createClient } from '@/lib/supabase/server';
import {
  createSocialOAuthState,
  isSocialOAuthPlatform,
  SOCIAL_OAUTH_STATE_COOKIE,
} from '@/lib/social/oauth-state';

export async function GET(request: NextRequest) {
  try {
    const { userId, accountId, role, account } = await getCurrentAccount();
    if (!canConnectSocialAccount(role)) {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    requireFeature(account, 'social_media');

    const rawPlatform =
      request.nextUrl.searchParams.get('platform') ?? 'instagram';
    if (!isSocialOAuthPlatform(rawPlatform)) {
      return NextResponse.json({ error: 'Invalid platform' }, { status: 400 });
    }
    const platform = rawPlatform;

    const dbPlatform = platform === 'lead_ads' ? 'facebook' : platform;
    const maxSocialAccounts = getPlanDefinition(
      account?.plan_tier
    ).maxSocialAccounts;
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
      return NextResponse.json(
        {
          error: `Your plan allows up to ${maxSocialAccounts} connected social accounts.`,
          code: 'social_account_limit_reached',
          limit: maxSocialAccounts,
        },
        { status: 403 }
      );
    }

    const metaAppId =
      process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID;
    if (!metaAppId) {
      return NextResponse.json(
        { error: 'META_APP_ID is not configured' },
        { status: 500 }
      );
    }

    const siteUrl = (
      process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin
    ).replace(/\/+$/, '');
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
      return NextResponse.json(
        { error: 'OAuth state signing is not configured' },
        { status: 500 }
      );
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
      secure: process.env.NODE_ENV === 'production',
      path: '/api/social/callback',
      maxAge: 600,
    });
    return response;
  } catch (err) {
    if (err instanceof PlanGateError) {
      return toErrorResponse(err);
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unauthorized' },
      { status: 401 }
    );
  }
}
