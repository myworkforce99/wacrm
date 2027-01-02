import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import {
  resumePendingExecution,
  runAutomationsForTrigger,
} from '@/lib/automations/engine';
import type { AutomationContext } from '@/lib/automations/engine';
import { verifyCronAuth } from '@/lib/cron/auth';
import { getBlockedAccountIds } from '@/lib/billing/entitlements';
import {
  claimBroadcastDelivery,
  markBroadcastSending,
  planBroadcastResume,
  releaseBroadcastDelivery,
} from '@/lib/whatsapp/broadcast-resume';
import {
  BroadcastError,
  deliverBroadcast,
  finalizeBroadcastStatus,
} from '@/lib/whatsapp/broadcast-core';

const DEFAULT_SLA_MINUTES = 30;

/**
 * Drain due `automation_pending_executions` rows, due `'scheduled'`
 * broadcasts, and active `sla_breach` sweeps.
 *
 * Meant to be hit on a schedule (Vercel Cron / external pinger) — requires
 * a shared secret via Bearer token (Vercel Cron) or `x-cron-secret` header.
 */
export async function GET(request: Request) {
  if (!verifyCronAuth(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = supabaseAdmin();
  const nowIso = new Date().toISOString();

  // 1. Due delayed automation steps
  const { data: due, error } = await admin
    .from('automation_pending_executions')
    .select('*')
    .eq('status', 'pending')
    .lte('run_at', nowIso)
    .order('run_at', { ascending: true })
    .limit(50);

  if (error)
    return NextResponse.json({ error: error.message }, { status: 500 });

  let processed = 0;
  if (due && due.length > 0) {
    const blockedAccountIds = await getBlockedAccountIds(
      admin,
      due.map((r) => r.account_id as string)
    );

    for (const row of due) {
      if (blockedAccountIds.has(row.account_id as string)) continue;
      const { data: claim } = await admin
        .from('automation_pending_executions')
        .update({ status: 'running' })
        .eq('id', row.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();
      if (!claim) continue;

      await resumePendingExecution({
        id: row.id as string,
        automation_id: row.automation_id as string,
        account_id: row.account_id as string,
        user_id: row.user_id as string,
        contact_id: (row.contact_id as string | null) ?? null,
        log_id: (row.log_id as string | null) ?? null,
        parent_step_id: (row.parent_step_id as string | null) ?? null,
        branch: (row.branch as 'yes' | 'no' | null) ?? null,
        next_step_position: row.next_step_position as number,
        context: (row.context as AutomationContext) ?? {},
      });
      processed++;
    }
  }

  // 2. Due scheduled broadcasts
  let scheduledBroadcasts = 0;
  const { data: dueBroadcasts } = await admin
    .from('broadcasts')
    .select('id, account_id')
    .eq('status', 'scheduled')
    .lte('scheduled_at', nowIso)
    .order('scheduled_at', { ascending: true })
    .limit(10);

  if (dueBroadcasts && dueBroadcasts.length > 0) {
    const blockedBcAccounts = await getBlockedAccountIds(
      admin,
      dueBroadcasts.map((b) => b.account_id as string)
    );

    for (const bc of dueBroadcasts) {
      const bcId = bc.id as string;
      const bcAccountId = bc.account_id as string;
      if (blockedBcAccounts.has(bcAccountId)) continue;

      const claimed = await claimBroadcastDelivery(admin, bcAccountId, bcId);
      if (!claimed) continue;

      try {
        await markBroadcastSending(admin, bcId);
        const { plan } = await planBroadcastResume(
          admin,
          bcAccountId,
          bcId,
          'pending'
        );
        await deliverBroadcast(admin, plan);
        scheduledBroadcasts++;
      } catch (err) {
        if (err instanceof BroadcastError && err.code === 'nothing_to_resume') {
          await finalizeBroadcastStatus(admin, bcId);
        } else {
          console.error(
            '[automations/cron] scheduled broadcast failed:',
            bcId,
            err
          );
        }
      } finally {
        await releaseBroadcastDelivery(admin, bcId);
      }
    }
  }

  // 3. Active `sla_breach` automation sweep
  let slaBreaches = 0;
  const { data: slaRules } = await admin
    .from('automations')
    .select('id, account_id, trigger_config')
    .eq('trigger_type', 'sla_breach')
    .eq('is_active', true);

  if (slaRules && slaRules.length > 0) {
    const blockedSlaAccounts = await getBlockedAccountIds(
      admin,
      slaRules.map((r) => r.account_id as string)
    );

    for (const rule of slaRules) {
      const ruleId = rule.id as string;
      const accountId = rule.account_id as string;
      if (blockedSlaAccounts.has(accountId)) continue;

      const cfg = (rule.trigger_config ?? {}) as Record<string, unknown>;
      const rawMinutes = Number(cfg.threshold_minutes ?? DEFAULT_SLA_MINUTES);
      const thresholdMinutes =
        Number.isFinite(rawMinutes) && rawMinutes >= 5
          ? rawMinutes
          : DEFAULT_SLA_MINUTES;
      const cutoffIso = new Date(
        Date.now() - thresholdMinutes * 60_000
      ).toISOString();

      const { data: breachedConvs } = await admin
        .from('conversations')
        .select('id, contact_id, first_unanswered_at, assigned_agent_id')
        .eq('account_id', accountId)
        .eq('status', 'open')
        .not('first_unanswered_at', 'is', null)
        .lt('first_unanswered_at', cutoffIso)
        .limit(50);

      if (!breachedConvs || breachedConvs.length === 0) continue;

      const contactIds = Array.from(
        new Set(
          breachedConvs
            .map((c) => c.contact_id as string | null)
            .filter((id): id is string => Boolean(id))
        )
      );
      if (contactIds.length === 0) continue;

      const earliestUnanswered = breachedConvs.reduce((min, c) => {
        const ts = String(c.first_unanswered_at ?? '');
        return !min || (ts && ts < min) ? ts : min;
      }, '');

      const { data: recentLogs } = await admin
        .from('automation_logs')
        .select('contact_id, created_at')
        .eq('automation_id', ruleId)
        .eq('trigger_event', 'sla_breach')
        .in('contact_id', contactIds)
        .gte('created_at', earliestUnanswered);

      const lastLoggedByContact = new Map<string, string>();
      for (const l of recentLogs ?? []) {
        const cid = l.contact_id as string | null;
        const created = String(l.created_at ?? '');
        if (!cid || !created) continue;
        const prev = lastLoggedByContact.get(cid);
        if (!prev || created > prev) lastLoggedByContact.set(cid, created);
      }

      for (const conv of breachedConvs) {
        const cid = conv.contact_id as string | null;
        const firstUnanswered = String(conv.first_unanswered_at ?? '');
        if (!cid || !firstUnanswered) continue;
        const prevLog = lastLoggedByContact.get(cid);
        if (prevLog && prevLog >= firstUnanswered) continue;

        lastLoggedByContact.set(cid, nowIso);
        const breachMinutes = Math.max(
          thresholdMinutes,
          Math.floor(
            (Date.now() - new Date(firstUnanswered).getTime()) / 60_000
          )
        );
        await runAutomationsForTrigger({
          accountId,
          onlyAutomationId: ruleId,
          triggerType: 'sla_breach',
          contactId: cid,
          context: {
            conversation_id: conv.id as string,
            agent_id: (conv.assigned_agent_id as string | null) ?? undefined,
            vars: {
              breach_minutes: breachMinutes,
              threshold_minutes: thresholdMinutes,
            },
          },
        });
        slaBreaches++;
      }
    }
  }

  return NextResponse.json({
    processed,
    ...(scheduledBroadcasts > 0 ? { scheduledBroadcasts } : {}),
    ...(slaBreaches > 0 ? { slaBreaches } : {}),
  });
}
