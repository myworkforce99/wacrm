import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { startOfDay, subDays } from 'date-fns';
import { verifyCronAuth } from '@/lib/cron/auth';
import { isSubscriptionBlocked } from '@/lib/billing/entitlements';
import { sendPushToUser } from '@/lib/push';
import {
  extractWorkspaceSettings,
  formatDateInTimezone,
  formatWorkspaceCurrency,
} from '@/lib/workspace/branding';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const token = url.searchParams.get('token');
    const isTokenValid =
      token && process.env.CRON_SECRET && token === process.env.CRON_SECRET;

    if (
      !verifyCronAuth(request) &&
      !isTokenValid &&
      process.env.NODE_ENV !== 'development'
    ) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const admin = supabaseAdmin();

    const { data: accounts, error: accErr } = await admin
      .from('accounts')
      .select(
        'id, name, default_currency, settings, subscription_status, current_period_end'
      )
      .in('subscription_status', ['active', 'trialing']);

    if (accErr) {
      console.error('[cron/weekly-report] fetch accounts error:', accErr);
      return NextResponse.json({ error: accErr.message }, { status: 500 });
    }

    const now = new Date();
    const sevenDaysAgo = startOfDay(subDays(now, 7)).toISOString();
    const fourteenDaysAgo = startOfDay(subDays(now, 14)).toISOString();
    const todayStr = startOfDay(now).toISOString();

    const reports = [];

    for (const account of accounts || []) {
      if (
        isSubscriptionBlocked(
          (account as { subscription_status?: string | null })
            .subscription_status,
          (account as { current_period_end?: string | null }).current_period_end
        )
      ) {
        continue;
      }
      // 1. New Leads
      const { count: newLeadsThisWeek } = await admin
        .from('contacts')
        .select('*', { count: 'exact', head: true })
        .eq('account_id', account.id)
        .gte('created_at', sevenDaysAgo);

      const { count: newLeadsLastWeek } = await admin
        .from('contacts')
        .select('*', { count: 'exact', head: true })
        .eq('account_id', account.id)
        .gte('created_at', fourteenDaysAgo)
        .lt('created_at', sevenDaysAgo);

      // 2. Site Visits
      const { data: visits } = await admin
        .from('site_visits')
        .select('status, created_at, scheduled_at, contact_id')
        .eq('account_id', account.id)
        .gte('updated_at', sevenDaysAgo);

      const scheduledVisits =
        visits?.filter(
          (v) => v.status === 'pending' || v.status === 'confirmed'
        ).length || 0;
      const completedVisits =
        visits?.filter((v) => v.status === 'completed').length || 0;
      const noShowVisits =
        visits?.filter((v) => v.status === 'no_show').length || 0;

      // 3. Deals Closed
      const { data: closedDeals } = await admin
        .from('deals')
        .select('value')
        .eq('status', 'won')
        .eq('account_id', account.id)
        .gte('updated_at', sevenDaysAgo);

      const dealsCount = closedDeals?.length || 0;
      const dealsValue =
        closedDeals?.reduce((sum, d) => sum + (d.value || 0), 0) || 0;

      // 4. Top Agent
      let topAgentName = 'None';
      const completedVisitContacts =
        visits
          ?.filter((v) => v.status === 'completed' && v.contact_id)
          .map((v) => v.contact_id as string) || [];
      if (completedVisitContacts.length > 0) {
        const { data: convs } = await admin
          .from('conversations')
          .select('contact_id, assigned_agent_id')
          .in('contact_id', completedVisitContacts)
          .not('assigned_agent_id', 'is', null);

        if (convs && convs.length > 0) {
          const contactToAgent = new Map<string, string>();
          convs.forEach((c) => {
            if (c.assigned_agent_id)
              contactToAgent.set(c.contact_id, c.assigned_agent_id);
          });

          const counts: Record<string, number> = {};
          completedVisitContacts.forEach((cid) => {
            const agentId = contactToAgent.get(cid);
            if (agentId) {
              counts[agentId] = (counts[agentId] || 0) + 1;
            }
          });

          const sortedAgents = Object.keys(counts).sort(
            (a, b) => counts[b] - counts[a]
          );
          const topAgentId = sortedAgents.length > 0 ? sortedAgents[0] : null;

          if (topAgentId) {
            const { data: prof } = await admin
              .from('profiles')
              .select('full_name')
              .eq('user_id', topAgentId)
              .single();
            if (prof) topAgentName = prof.full_name;
          }
        }
      }

      // 5. Stale Leads
      const { count: overdueTasks } = await admin
        .from('tasks')
        .select('*', { count: 'exact', head: true })
        .eq('account_id', account.id)
        .eq('done', false)
        .lt('due_at', todayStr);

      const { count: overdueConvs } = await admin
        .from('conversations')
        .select('id, contacts!inner(account_id)', {
          count: 'exact',
          head: true,
        })
        .eq('contacts.account_id', account.id)
        .not('first_unanswered_at', 'is', null)
        .lt(
          'first_unanswered_at',
          new Date(Date.now() - 30 * 60000).toISOString()
        );

      const staleLeadsCount = (overdueTasks || 0) + (overdueConvs || 0);

      const ws = extractWorkspaceSettings(
        (account as { settings?: Record<string, unknown> | null }).settings
      );
      const currency =
        (account as { default_currency?: string | null }).default_currency ||
        'INR';

      const report = {
        accountId: account.id,
        accountName: account.name,
        timezone: ws.timezone,
        date: formatDateInTimezone(now, ws.timezone),
        newLeadsThisWeek: newLeadsThisWeek || 0,
        newLeadsLastWeek: newLeadsLastWeek || 0,
        scheduledVisits,
        completedVisits,
        noShowVisits,
        dealsCount,
        dealsValueFormatted: formatWorkspaceCurrency(dealsValue, currency),
        topAgentName,
        staleLeadsCount,
      };

      reports.push(report);

      // Deliver weekly summary to workspace owners & admins via in-app
      // notifications + Web Push (deduplicated per title/day so cron retries
      // do not spam recipients).
      const summaryTitle = `Weekly Executive Summary (${report.date})`;
      const summaryBody = `Leads: ${report.newLeadsThisWeek} (vs ${report.newLeadsLastWeek} last wk) • Visits: ${report.completedVisits} completed / ${report.scheduledVisits} upcoming / ${report.noShowVisits} no-show • Won: ${report.dealsCount} (${report.dealsValueFormatted}) • Top Agent: ${report.topAgentName} • Overdue: ${report.staleLeadsCount}`;

      const { data: recipients } = await admin
        .from('profiles')
        .select('user_id')
        .eq('account_id', account.id)
        .in('account_role', ['owner', 'admin']);

      const recipientIds = Array.from(
        new Set(
          (recipients ?? [])
            .map((r: { user_id?: string | null }) => r.user_id)
            .filter((id): id is string => Boolean(id))
        )
      );

      if (recipientIds.length > 0) {
        const twelveHoursAgo = new Date(
          now.getTime() - 12 * 60 * 60 * 1000
        ).toISOString();
        const { data: existingNotifs } = await admin
          .from('notifications')
          .select('user_id')
          .eq('account_id', account.id)
          .eq('title', summaryTitle)
          .gte('created_at', twelveHoursAgo);

        const alreadyNotified = new Set(
          (existingNotifs ?? []).map((n: { user_id: string }) => n.user_id)
        );
        const pendingRecipients = recipientIds.filter(
          (uid) => !alreadyNotified.has(uid)
        );

        if (pendingRecipients.length > 0) {
          const notifRows = pendingRecipients.map((uid) => ({
            account_id: account.id,
            user_id: uid,
            type: 'conversation_assigned' as const,
            title: summaryTitle,
            body: summaryBody,
          }));
          const { error: notifErr } = await admin
            .from('notifications')
            .insert(notifRows);
          if (notifErr) {
            console.error(
              `[cron/weekly-report] notification insert failed for ${account.id}:`,
              notifErr.message
            );
          }

          await Promise.allSettled(
            pendingRecipients.map((uid) =>
              sendPushToUser(uid, {
                title: summaryTitle,
                body: summaryBody,
                url: '/dashboard',
              })
            )
          );
        }
      }
    }

    return NextResponse.json({ success: true, processed: reports.length });
  } catch (err) {
    console.error('[cron/weekly-report] error:', err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
