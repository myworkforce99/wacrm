import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { runAutomationsForTrigger } from '@/lib/automations/engine';
import { sendPushToAccount } from '@/lib/push';
import { verifyCronAuth } from '@/lib/cron/auth';
import { isSubscriptionBlocked } from '@/lib/billing/entitlements';
import {
  extractWorkspaceSettings,
  formatDateInTimezone,
} from '@/lib/workspace/branding';

export async function GET(request: Request) {
  if (!verifyCronAuth(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = supabaseAdmin();

  const { data: accountsMeta } = await admin
    .from('accounts')
    .select('id, settings, subscription_status, current_period_end');
  const timezoneByAccount = new Map<string, string>();
  const blockedAccountIds = new Set<string>();
  for (const acc of accountsMeta ?? []) {
    const ws = extractWorkspaceSettings(
      acc.settings as Record<string, unknown> | null
    );
    timezoneByAccount.set(acc.id as string, ws.timezone);
    if (
      isSubscriptionBlocked(
        acc.subscription_status as string | null,
        acc.current_period_end as string | null
      )
    ) {
      blockedAccountIds.add(acc.id as string);
    }
  }

  // 1. T-24h confirmation reminder (status: pending, reminded_24h: false)
  const tomorrowStart = new Date();
  tomorrowStart.setHours(tomorrowStart.getHours() + 23);
  const tomorrowEnd = new Date();
  tomorrowEnd.setHours(tomorrowEnd.getHours() + 25);

  const { data: visits24h } = await admin
    .from('site_visits')
    .select('*, contacts(*), properties(*)')
    .eq('status', 'pending')
    .eq('reminded_24h', false)
    .gte('scheduled_at', tomorrowStart.toISOString())
    .lte('scheduled_at', tomorrowEnd.toISOString());

  if (visits24h && visits24h.length > 0) {
    for (const visit of visits24h) {
      if (!visit.contact_id || blockedAccountIds.has(visit.account_id))
        continue;
      await runAutomationsForTrigger({
        accountId: visit.account_id,
        triggerType: 'visit_reminder_24h',
        contactId: visit.contact_id,
        context: {
          vars: {
            visit_id: visit.id,
            property_title: visit.properties?.title || 'the property',
            scheduled_at: formatDateInTimezone(
              visit.scheduled_at,
              timezoneByAccount.get(visit.account_id),
              {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              }
            ),
          },
        },
      });
      await admin
        .from('site_visits')
        .update({ reminded_24h: true })
        .eq('id', visit.id);

      sendPushToAccount(visit.account_id, {
        title: 'Visit Reminder (24h)',
        body: `Upcoming visit tomorrow at ${visit.properties?.title || 'property'} for ${visit.contacts?.name || 'client'}`,
        url: '/site-visits',
      }).catch(console.error);
    }
  }

  // 2. T-2h reminder with location (status: confirmed, reminded_2h: false)
  const in2hStart = new Date();
  in2hStart.setHours(in2hStart.getHours() + 1);
  const in2hEnd = new Date();
  in2hEnd.setHours(in2hEnd.getHours() + 3);

  const { data: visits2h } = await admin
    .from('site_visits')
    .select('*, contacts(*), properties(*)')
    .eq('status', 'confirmed')
    .eq('reminded_2h', false)
    .gte('scheduled_at', in2hStart.toISOString())
    .lte('scheduled_at', in2hEnd.toISOString());

  if (visits2h && visits2h.length > 0) {
    for (const visit of visits2h) {
      if (!visit.contact_id || blockedAccountIds.has(visit.account_id))
        continue;
      await runAutomationsForTrigger({
        accountId: visit.account_id,
        triggerType: 'visit_reminder_2h',
        contactId: visit.contact_id,
        context: {
          vars: {
            visit_id: visit.id,
            property_title: visit.properties?.title || 'the property',
            scheduled_at: formatDateInTimezone(
              visit.scheduled_at,
              timezoneByAccount.get(visit.account_id),
              {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              }
            ),
          },
        },
      });
      await admin
        .from('site_visits')
        .update({ reminded_2h: true })
        .eq('id', visit.id);

      sendPushToAccount(visit.account_id, {
        title: 'Visit Reminder (2h)',
        body: `Upcoming visit in 2 hours at ${visit.properties?.title || 'property'} for ${visit.contacts?.name || 'client'}`,
        url: '/site-visits',
      }).catch(console.error);
    }
  }

  // 3. No-show recovery (status: pending, passed scheduled_at)
  const now = new Date();
  const { data: noShows } = await admin
    .from('site_visits')
    .select('*, contacts(*), properties(*)')
    .eq('status', 'pending')
    .lt('scheduled_at', now.toISOString());

  if (noShows && noShows.length > 0) {
    for (const visit of noShows) {
      if (!visit.contact_id || blockedAccountIds.has(visit.account_id))
        continue;
      await runAutomationsForTrigger({
        accountId: visit.account_id,
        triggerType: 'visit_no_show',
        contactId: visit.contact_id,
        context: {
          vars: {
            visit_id: visit.id,
            property_title: visit.properties?.title || 'the property',
            scheduled_at: formatDateInTimezone(
              visit.scheduled_at,
              timezoneByAccount.get(visit.account_id),
              {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              }
            ),
          },
        },
      });
      await admin
        .from('site_visits')
        .update({ status: 'no_show' })
        .eq('id', visit.id);
    }
  }

  return NextResponse.json({
    success: true,
    processed24h: visits24h?.length || 0,
    processed2h: visits2h?.length || 0,
    processedNoShows: noShows?.length || 0,
  });
}
