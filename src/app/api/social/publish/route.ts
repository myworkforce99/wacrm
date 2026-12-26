import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAccount } from '@/lib/auth/account';
import { canPublishSocialPost } from '@/lib/auth/roles';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { decryptToken } from '@/lib/social/encryption';
import {
  publishInstagramPost,
  publishFacebookPost,
} from '@/lib/social/meta-api';
import { PlanGateError } from '@/lib/billing/entitlements';
import { requireLiveFeature } from '@/lib/billing/catalog';
import { loadPlatformControlStatus } from '@/lib/platform/status';

function planGateErrorResponse(err: PlanGateError) {
  return NextResponse.json(
    {
      error: err.message,
      code: err.code,
      ...(err.feature ? { feature: err.feature } : {}),
      ...(err.requiredPlan ? { required_plan: err.requiredPlan } : {}),
    },
    { status: err.status }
  );
}

export async function POST(request: NextRequest) {
  let accountId: string | null = null;
  const internalSecret = request.headers.get('x-internal-secret');
  const configuredSecret = process.env.INTERNAL_API_SECRET;

  const isInternal = (() => {
    if (!configuredSecret || !internalSecret) return false;
    const bufA = Buffer.from(internalSecret, 'utf8');
    const bufB = Buffer.from(configuredSecret, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  })();

  if (!isInternal) {
    try {
      const auth = await getCurrentAccount();
      if (!canPublishSocialPost(auth.role)) {
        return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
      }
      await requireLiveFeature(auth.account, 'social_media');
      accountId = auth.accountId;
    } catch (err) {
      if (err instanceof PlanGateError) {
        return planGateErrorResponse(err);
      }
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
  }

  const body = (await request.json().catch(() => ({}))) as {
    post_id?: string;
  };
  const postId = body.post_id;
  if (!postId) {
    return NextResponse.json({ error: 'MISSING_POST_ID' }, { status: 400 });
  }

  const platformStatus = await loadPlatformControlStatus();
  if (!platformStatus.social_publishing_enabled) {
    return NextResponse.json(
      {
        error:
          platformStatus.maintenance_banner_message ||
          'Social publishing is temporarily paused for platform maintenance.',
        code: 'service_paused_by_operator',
      },
      { status: 503 }
    );
  }

  const db = isInternal
    ? createAdminClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!
      )
    : await createClient();

  // Fetch post + social account (+ account plan/subscription status for internal calls)
  let query = db
    .from('social_posts')
    .select(
      '*, social_account:social_accounts(*), account:accounts(plan_tier, subscription_status, current_period_end)'
    )
    .eq('id', postId);

  if (accountId) {
    query = query.eq('account_id', accountId);
  }

  const { data: post, error: postErr } = await query.single();

  if (postErr || !post || !post.social_account) {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }

  const postAccount = Array.isArray(post.account)
    ? post.account[0]
    : post.account;
  if (postAccount) {
    try {
      await requireLiveFeature(postAccount, 'social_media');
    } catch (err) {
      if (err instanceof PlanGateError) {
        return planGateErrorResponse(err);
      }
      throw err;
    }
  }

  if (post.social_account.is_active === false) {
    await db
      .from('social_posts')
      .update({
        status: 'failed',
        failure_reason: 'Social account is disconnected',
      })
      .eq('id', postId);
    return NextResponse.json(
      { error: 'SOCIAL_ACCOUNT_DISCONNECTED' },
      { status: 400 }
    );
  }

  if (!post.media_url) {
    return NextResponse.json({ error: 'MISSING_MEDIA' }, { status: 400 });
  }

  if (post.status === 'published' && post.platform_post_id) {
    return NextResponse.json({
      success: true,
      platform_post_id: post.platform_post_id,
      already_published: true,
    });
  }

  let accessToken: string;
  try {
    accessToken = decryptToken(post.social_account.access_token_enc);
  } catch {
    await db
      .from('social_posts')
      .update({
        status: 'failed',
        failure_reason: 'Decryption failed for social account token',
      })
      .eq('id', postId);
    return NextResponse.json(
      { error: 'TOKEN_DECRYPTION_FAILED' },
      { status: 500 }
    );
  }

  // Mark as publishing
  await db
    .from('social_posts')
    .update({
      status: 'publishing',
      last_attempt_at: new Date().toISOString(),
    })
    .eq('id', postId);

  let result;
  if (post.social_account.platform === 'instagram') {
    result = await publishInstagramPost({
      igUserId: post.social_account.platform_user_id,
      accessToken,
      imageUrl: post.media_url,
      caption: post.caption ?? undefined,
    });
  } else {
    result = await publishFacebookPost({
      pageId: post.social_account.platform_user_id,
      accessToken,
      imageUrl: post.media_url,
      caption: post.caption ?? undefined,
    });
  }

  await db
    .from('social_posts')
    .update({
      status: result.success ? 'published' : 'failed',
      platform_post_id: result.platform_post_id ?? null,
      failure_reason: result.error ?? null,
    })
    .eq('id', postId);

  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: 502 });
  }

  return NextResponse.json({
    success: true,
    platform_post_id: result.platform_post_id,
  });
}
