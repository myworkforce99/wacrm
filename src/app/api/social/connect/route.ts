import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAccount } from '@/lib/auth/account';
import { canConnectSocialAccount } from '@/lib/auth/roles';
import { META_OAUTH_DIALOG_BASE } from '@/lib/meta/constants';

export async function GET(request: NextRequest) {
  try {
    const { role } = await getCurrentAccount();
    if (!canConnectSocialAccount(role)) {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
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

    const platform =
      request.nextUrl.searchParams.get('platform') ?? 'instagram';
    const scopes =
      platform === 'instagram'
        ? 'instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement,business_management'
        : platform === 'lead_ads'
          ? 'leads_retrieval,pages_show_list,pages_read_engagement,pages_manage_metadata,business_management'
          : 'pages_show_list,pages_read_engagement,pages_manage_posts,business_management';

    const socialConfigId =
      process.env.NEXT_PUBLIC_META_SOCIAL_CONFIG_ID ||
      process.env.META_SOCIAL_CONFIG_ID;

    const state = Buffer.from(JSON.stringify({ platform })).toString('base64');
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

    return NextResponse.redirect(url.toString());
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unauthorized' },
      { status: 401 }
    );
  }
}
