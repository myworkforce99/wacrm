import { NextResponse } from 'next/server';
import { verifyCronAuth } from '@/lib/cron/auth';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { isSubscriptionBlocked } from '@/lib/billing/entitlements';
import { isPlatformServiceEnabled } from '@/lib/platform/status';
import { decryptToken } from '@/lib/social/encryption';
import {
  publishFacebookPost,
  publishInstagramPost,
} from '@/lib/social/meta-api';
import { sendPushToUser } from '@/lib/push';

interface DuePostRow {
  id: string;
  account_id?: string | null;
  caption: string | null;
  media_url: string | null;
  retry_count: number | null;
  account?:
    | {
        owner_user_id?: string | null;
        subscription_status?: string | null;
        current_period_end?: string | null;
      }
    | Array<{
        owner_user_id?: string | null;
        subscription_status?: string | null;
        current_period_end?: string | null;
      }>
    | null;
  social_account:
    | {
        platform: string;
        platform_user_id: string;
        access_token_enc: string;
        is_active: boolean | null;
      }
    | Array<{
        platform: string;
        platform_user_id: string;
        access_token_enc: string;
        is_active: boolean | null;
      }>
    | null;
}

const MAX_ATTEMPTS = 3;

export async function GET(request: Request) {
  if (!verifyCronAuth(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!(await isPlatformServiceEnabled('social_publishing_enabled'))) {
    return NextResponse.json(
      {
        error:
          'Social publishing is temporarily paused for platform maintenance.',
        code: 'service_paused_by_operator',
      },
      { status: 503 }
    );
  }

  const admin = supabaseAdmin();
  const nowIso = new Date().toISOString();

  const { data: duePosts, error: fetchErr } = await admin
    .from('social_posts')
    .select(
      'id, account_id, caption, media_url, retry_count, account:accounts(owner_user_id, subscription_status, current_period_end), social_account:social_accounts(platform, platform_user_id, access_token_enc, is_active)'
    )
    .eq('status', 'scheduled')
    .lte('scheduled_at', nowIso)
    .lt('retry_count', MAX_ATTEMPTS)
    .order('scheduled_at', { ascending: true })
    .limit(20);

  if (fetchErr) {
    console.error('[social-posts-cron] query failed:', fetchErr.message);
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }

  if (!duePosts || duePosts.length === 0) {
    return NextResponse.json({ processed: 0, published: 0, failed: 0 });
  }

  let processed = 0;
  let published = 0;
  let failed = 0;

  for (const row of duePosts as DuePostRow[]) {
    const tenantAccount = Array.isArray(row.account)
      ? row.account[0]
      : row.account;
    if (
      tenantAccount &&
      isSubscriptionBlocked(
        tenantAccount.subscription_status,
        tenantAccount.current_period_end
      )
    ) {
      continue;
    }

    const nextRetry = (row.retry_count ?? 0) + 1;

    // Atomically claim the post so concurrent cron ticks never double-publish
    const { data: claimed } = await admin
      .from('social_posts')
      .update({
        status: 'publishing',
        last_attempt_at: nowIso,
        retry_count: nextRetry,
      })
      .eq('id', row.id)
      .eq('status', 'scheduled')
      .select('id')
      .maybeSingle();

    if (!claimed) continue;
    processed++;

    const account = Array.isArray(row.social_account)
      ? row.social_account[0]
      : row.social_account;

    if (!account || account.is_active === false) {
      await admin
        .from('social_posts')
        .update({
          status: 'failed',
          failure_reason: 'Social account is disconnected',
        })
        .eq('id', row.id);
      failed++;
      continue;
    }

    if (!row.media_url) {
      await admin
        .from('social_posts')
        .update({
          status: 'failed',
          failure_reason: 'Missing media URL',
        })
        .eq('id', row.id);
      failed++;
      continue;
    }

    let accessToken: string;
    try {
      accessToken = decryptToken(account.access_token_enc);
    } catch {
      await admin
        .from('social_posts')
        .update({
          status: 'failed',
          failure_reason: 'Decryption failed for social account token',
        })
        .eq('id', row.id);
      failed++;
      continue;
    }

    const result =
      account.platform === 'instagram'
        ? await publishInstagramPost({
            igUserId: account.platform_user_id,
            accessToken,
            imageUrl: row.media_url,
            caption: row.caption ?? undefined,
          })
        : await publishFacebookPost({
            pageId: account.platform_user_id,
            accessToken,
            imageUrl: row.media_url,
            caption: row.caption ?? undefined,
          });

    if (result.success) {
      await admin
        .from('social_posts')
        .update({
          status: 'published',
          platform_post_id: result.platform_post_id ?? null,
          failure_reason: null,
        })
        .eq('id', row.id);
      published++;
    } else {
      const isPermanentAuthFailure = result.isAuthError === true;
      const isFinalFailure =
        isPermanentAuthFailure || nextRetry >= MAX_ATTEMPTS;
      const failureReason = isPermanentAuthFailure
        ? `Authorization expired or missing permissions — reconnect this account in Social Media (${result.error ?? 'Meta OAuth error'})`
        : (result.error ?? 'Scheduled publish failed');
      await admin
        .from('social_posts')
        .update({
          status: isFinalFailure ? 'failed' : 'scheduled',
          failure_reason: failureReason,
        })
        .eq('id', row.id);
      if (isFinalFailure && row.account_id && tenantAccount?.owner_user_id) {
        try {
          const title = isPermanentAuthFailure
            ? 'Social account authorization expired'
            : 'Scheduled social post failed';
          const notifTable = admin.from('notifications') as unknown as {
            insert?: (
              r: Record<string, unknown>
            ) => Promise<{ error?: unknown }>;
          };
          if (typeof notifTable.insert === 'function') {
            await notifTable.insert({
              account_id: row.account_id,
              user_id: tenantAccount.owner_user_id,
              type: 'weekly_report',
              action_url: '/social-media',
              title,
              body: failureReason,
            });
          }
          await sendPushToUser(tenantAccount.owner_user_id, {
            title,
            body: failureReason,
            url: '/social-media',
          });
        } catch (alertErr) {
          console.warn('[social-posts-cron] failure alert warning:', alertErr);
        }
      }
      failed++;
    }
  }

  return NextResponse.json({ processed, published, failed });
}
