import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { getPlatformAiStatusWithSettings } from '@/lib/ai/platform';
import {
  getPlatformInboundEmailConfig,
  getPlatformMetaConfig,
  getPlatformStripeConfig,
} from '@/lib/platform/config';

/**
 * GET /api/super-admin/health
 *
 * Returns platform Webhook & Cron health: recent failed `social_posts`,
 * failed `automation_logs`, unhealthy `whatsapp_config` rows, and
 * non-secret server `.env` configuration flags.
 */
export async function GET() {
  try {
    const { admin } = await requireSuperAdmin();
    const now = new Date();
    const nowIso = now.toISOString();
    const twoHoursAgoIso = new Date(
      now.getTime() - 2 * 60 * 60 * 1000
    ).toISOString();
    const fifteenMinAgoIso = new Date(
      now.getTime() - 15 * 60 * 1000
    ).toISOString();

    const [
      socialFailRes,
      autoFailRes,
      waHealthRes,
      accountsRes,
      stalledFlowsRes,
      failedFlowsRes,
      disabledWebhooksRes,
      degradedWebhooksRes,
      stuckBroadcastsRes,
      failedBroadcastsRes,
      overdueAutomationsRes,
    ] = await Promise.all([
      admin
        .from('social_posts')
        .select(
          'id, account_id, social_account_id, status, failure_reason, retry_count, last_attempt_at, scheduled_at, social_account:social_accounts(platform, display_name)'
        )
        .eq('status', 'failed')
        .order('last_attempt_at', { ascending: false, nullsFirst: false })
        .limit(20),
      admin
        .from('automation_logs')
        .select(
          'id, account_id, automation_id, status, error_message, created_at'
        )
        .eq('status', 'failed')
        .order('created_at', { ascending: false })
        .limit(20),
      admin
        .from('whatsapp_config')
        .select(
          'account_id, phone_number_id, status, registered_at, last_registration_error, updated_at'
        )
        .order('updated_at', { ascending: false })
        .limit(200),
      admin.from('accounts').select('id, name'),
      admin
        .from('flow_runs')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'active')
        .lt('last_advanced_at', twoHoursAgoIso),
      admin
        .from('flow_runs')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'failed'),
      admin
        .from('webhook_endpoints')
        .select('*', { count: 'exact', head: true })
        .eq('is_active', false),
      admin
        .from('webhook_endpoints')
        .select('*', { count: 'exact', head: true })
        .eq('is_active', true)
        .gte('failure_count', 5),
      admin
        .from('broadcasts')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'sending')
        .lt('updated_at', fifteenMinAgoIso),
      admin
        .from('broadcasts')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'failed'),
      admin
        .from('automation_pending_executions')
        .select('*', { count: 'exact', head: true })
        .in('status', ['pending', 'failed'])
        .lt('run_at', nowIso),
    ]);

    const queryErrors = [
      socialFailRes.error,
      autoFailRes.error,
      waHealthRes.error,
      accountsRes.error,
      stalledFlowsRes.error,
      failedFlowsRes.error,
      disabledWebhooksRes.error,
      degradedWebhooksRes.error,
      stuckBroadcastsRes.error,
      failedBroadcastsRes.error,
      overdueAutomationsRes.error,
    ].filter(Boolean);

    if (queryErrors.length > 0) {
      console.error('[super-admin/health GET] query error:', queryErrors[0]);
      return NextResponse.json(
        { error: 'Failed to load platform health' },
        { status: 500 }
      );
    }

    const accountName = new Map<string, string>();
    for (const a of accountsRes.data ?? []) {
      accountName.set(a.id, a.name);
    }

    const failedSocialPosts = (socialFailRes.data ?? []).map((p) => {
      const socialAccount = Array.isArray(p.social_account)
        ? p.social_account[0]
        : p.social_account;
      return {
        id: p.id,
        account_id: p.account_id,
        social_account_id: p.social_account_id,
        platform:
          (socialAccount as { platform?: string } | null)?.platform ?? 'social',
        display_name:
          (socialAccount as { display_name?: string } | null)?.display_name ??
          null,
        status: p.status,
        failure_reason: p.failure_reason,
        retry_count: p.retry_count,
        last_attempt_at: p.last_attempt_at,
        scheduled_at: p.scheduled_at,
        account_name: accountName.get(p.account_id) ?? p.account_id,
      };
    });

    const failedAutomationLogs = (autoFailRes.data ?? []).map((l) => ({
      id: l.id,
      account_id: l.account_id,
      automation_id: l.automation_id,
      status: l.status,
      error_message: l.error_message,
      created_at: l.created_at,
      account_name: accountName.get(l.account_id) ?? l.account_id,
    }));

    const waRows = waHealthRes.data ?? [];
    const unhealthyWhatsApp = waRows
      .filter(
        (w) =>
          w.status !== 'connected' ||
          Boolean(w.last_registration_error) ||
          !w.registered_at
      )
      .map((w) => ({
        ...w,
        account_name: accountName.get(w.account_id) ?? w.account_id,
      }));

    const [inboundCfg, metaCfg, stripeCfg, aiStatus] = await Promise.all([
      getPlatformInboundEmailConfig(),
      getPlatformMetaConfig(),
      getPlatformStripeConfig(),
      getPlatformAiStatusWithSettings(),
    ]);
    const inboundEmailDomain = inboundCfg.domain;

    return NextResponse.json({
      env: {
        inbound_email_domain: inboundEmailDomain,
        inbound_email_configured: Boolean(
          inboundEmailDomain && inboundCfg.webhookSecret
        ),
        cron_secret_configured: Boolean(
          process.env.CRON_SECRET?.trim() ||
          process.env.AUTOMATION_CRON_SECRET?.trim()
        ),
        internal_api_secret_configured: Boolean(
          process.env.INTERNAL_API_SECRET?.trim()
        ),
        meta_app_configured: Boolean(metaCfg.appId && metaCfg.appSecretRaw),
        meta_embedded_signup_configured: Boolean(
          metaCfg.appId && metaCfg.esConfigId
        ),
        stripe_configured: Boolean(
          stripeCfg.secretKey && stripeCfg.webhookSecret
        ),
        encryption_key_configured: Boolean(process.env.ENCRYPTION_KEY?.trim()),
        ai: aiStatus,
      },
      whatsapp_summary: {
        total_configured: waRows.length,
        healthy_count: waRows.length - unhealthyWhatsApp.length,
        unhealthy: unhealthyWhatsApp,
      },
      queue_summary: {
        stalled_flow_runs: stalledFlowsRes.count ?? 0,
        failed_flow_runs: failedFlowsRes.count ?? 0,
        disabled_webhooks: disabledWebhooksRes.count ?? 0,
        degraded_webhooks: degradedWebhooksRes.count ?? 0,
        stuck_broadcasts: stuckBroadcastsRes.count ?? 0,
        failed_broadcasts: failedBroadcastsRes.count ?? 0,
        overdue_automations: overdueAutomationsRes.count ?? 0,
        failed_social_posts: failedSocialPosts.length,
      },
      failed_social_posts: failedSocialPosts,
      failed_automation_logs: failedAutomationLogs,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
