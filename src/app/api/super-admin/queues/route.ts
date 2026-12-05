import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { scrubSecrets } from '@/lib/super-admin/scrub';

const QUEUE_LIMIT = 50;

/**
 * GET /api/super-admin/queues?accountId=
 *
 * Surfaces actionable stuck or failing operational queues across tenants:
 *   1. Failed / stuck-publishing `social_posts`
 *   2. Stuck-sending (>15m) or failed `broadcasts`
 *   3. Stalled-active (>2h) or failed `flow_runs`
 *   4. Overdue pending/failed `automation_pending_executions`
 *   5. Disabled or degraded (`failure_count >= 5`) `webhook_endpoints` (never exposes `secret`)
 */
export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const accountId =
      new URL(request.url).searchParams.get('accountId')?.trim() || '';

    const now = new Date();
    const nowIso = now.toISOString();
    const staleBroadcastCutoff = new Date(
      now.getTime() - 15 * 60 * 1000
    ).toISOString();
    const stalledFlowCutoff = new Date(
      now.getTime() - 2 * 60 * 60 * 1000
    ).toISOString();

    let socialQ = admin
      .from('social_posts')
      .select(
        'id, account_id, social_account_id, status, failure_reason, retry_count, scheduled_at, last_attempt_at, created_at, social_account:social_accounts(platform, display_name)'
      )
      .in('status', ['failed', 'publishing'])
      .order('last_attempt_at', { ascending: false, nullsFirst: false })
      .limit(QUEUE_LIMIT);

    let broadcastQ = admin
      .from('broadcasts')
      .select(
        'id, account_id, name, template_name, template_language, status, total_recipients, sent_count, delivered_count, failed_count, delivery_locked_at, created_at, updated_at'
      )
      .or(
        `status.eq.failed,and(status.eq.sending,updated_at.lt.${staleBroadcastCutoff})`
      )
      .order('updated_at', { ascending: false })
      .limit(QUEUE_LIMIT);

    let flowQ = admin
      .from('flow_runs')
      .select(
        'id, flow_id, account_id, contact_id, conversation_id, status, current_node_key, reprompt_count, end_reason, started_at, last_advanced_at, ended_at, flow:flows(name)'
      )
      .or(
        `status.eq.failed,and(status.eq.active,last_advanced_at.lt.${stalledFlowCutoff})`
      )
      .order('last_advanced_at', { ascending: true })
      .limit(QUEUE_LIMIT);

    let autoPendingQ = admin
      .from('automation_pending_executions')
      .select(
        'id, automation_id, account_id, contact_id, log_id, next_step_position, branch, status, run_at, created_at'
      )
      .in('status', ['pending', 'failed'])
      .lt('run_at', nowIso)
      .order('run_at', { ascending: true })
      .limit(QUEUE_LIMIT);

    let webhookQ = admin
      .from('webhook_endpoints')
      .select(
        'id, account_id, url, events, is_active, failure_count, last_delivery_at, created_at'
      )
      .or('is_active.eq.false,failure_count.gte.5')
      .order('failure_count', { ascending: false })
      .limit(QUEUE_LIMIT);

    if (accountId) {
      socialQ = socialQ.eq('account_id', accountId);
      broadcastQ = broadcastQ.eq('account_id', accountId);
      flowQ = flowQ.eq('account_id', accountId);
      autoPendingQ = autoPendingQ.eq('account_id', accountId);
      webhookQ = webhookQ.eq('account_id', accountId);
    }

    const [
      socialRes,
      broadcastRes,
      flowRes,
      autoPendingRes,
      webhookRes,
      accountsRes,
    ] = await Promise.all([
      socialQ,
      broadcastQ,
      flowQ,
      autoPendingQ,
      webhookQ,
      admin.from('accounts').select('id, name'),
    ]);

    const firstErr =
      socialRes.error ??
      broadcastRes.error ??
      flowRes.error ??
      autoPendingRes.error ??
      webhookRes.error;
    if (firstErr) {
      console.error('[super-admin/queues GET] query error:', firstErr);
      return NextResponse.json(
        { error: 'Failed to load operational queues' },
        { status: 500 }
      );
    }

    const accountName = new Map<string, string>();
    for (const a of accountsRes.data ?? []) {
      accountName.set(a.id, a.name);
    }

    const socialPosts = (socialRes.data ?? []).map((p) => {
      const sa = Array.isArray(p.social_account)
        ? p.social_account[0]
        : p.social_account;
      return {
        id: p.id,
        account_id: p.account_id,
        account_name: accountName.get(p.account_id) ?? p.account_id,
        social_account_id: p.social_account_id,
        platform: (sa as { platform?: string } | null)?.platform ?? 'social',
        display_name:
          (sa as { display_name?: string } | null)?.display_name ?? null,
        status: p.status,
        failure_reason: p.failure_reason,
        retry_count: p.retry_count ?? 0,
        scheduled_at: p.scheduled_at,
        last_attempt_at: p.last_attempt_at,
        created_at: p.created_at,
      };
    });

    const broadcasts = (broadcastRes.data ?? []).map((b) => ({
      ...b,
      account_name: accountName.get(b.account_id) ?? b.account_id,
    }));

    const flowRuns = (flowRes.data ?? []).map((f) => {
      const flowObj = Array.isArray(f.flow) ? f.flow[0] : f.flow;
      return {
        id: f.id,
        flow_id: f.flow_id,
        flow_name: (flowObj as { name?: string } | null)?.name ?? null,
        account_id: f.account_id,
        account_name: accountName.get(f.account_id) ?? f.account_id,
        contact_id: f.contact_id,
        conversation_id: f.conversation_id,
        status: f.status,
        current_node_key: f.current_node_key,
        reprompt_count: f.reprompt_count,
        end_reason: f.end_reason,
        started_at: f.started_at,
        last_advanced_at: f.last_advanced_at,
        ended_at: f.ended_at,
      };
    });

    const automationPending = (autoPendingRes.data ?? []).map((a) => ({
      ...a,
      account_name: accountName.get(a.account_id) ?? a.account_id,
    }));

    const webhookEndpoints = (webhookRes.data ?? []).map((w) => ({
      ...w,
      account_name: accountName.get(w.account_id) ?? w.account_id,
    }));

    return NextResponse.json(
      scrubSecrets({
        counts: {
          social_posts: socialPosts.length,
          broadcasts: broadcasts.length,
          flow_runs: flowRuns.length,
          automation_pending: automationPending.length,
          webhook_endpoints: webhookEndpoints.length,
        },
        social_posts: socialPosts,
        broadcasts,
        flow_runs: flowRuns,
        automation_pending: automationPending,
        webhook_endpoints: webhookEndpoints,
      })
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
