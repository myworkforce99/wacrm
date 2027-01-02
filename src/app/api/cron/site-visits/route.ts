import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { runAutomationsForTrigger } from '@/lib/automations/engine';
import { sendPushToAccount, sendPushToUser } from '@/lib/push';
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

  // 2. T-2h reminder with location + Google Maps pin (status: confirmed, reminded_2h: false)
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
            maps_url: visit.properties?.maps_url || '',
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

  // 3. No-show recovery with 2h grace period (status: pending, passed scheduled_at + 2h)
  const twoHoursAgoIso = new Date(
    Date.now() - 2 * 60 * 60 * 1000
  ).toISOString();
  const { data: noShows } = await admin
    .from('site_visits')
    .select('*, contacts(*), properties(*)')
    .eq('status', 'pending')
    .lt('scheduled_at', twoHoursAgoIso);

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

  // 4. Post-visit outcome prompt (confirmed visits 2h+ past scheduled_at with no outcome logged yet)
  let promptedOutcomes = 0;
  try {
    const { data: needOutcome } = await admin
      .from('site_visits')
      .select(
        'id, account_id, contact_id, assigned_agent_id, contacts(name, phone), properties(title)'
      )
      .eq('status', 'confirmed')
      .is('outcome_logged_at', null)
      .is('outcome_prompted_at', null)
      .lt('scheduled_at', twoHoursAgoIso)
      .limit(50);

    for (const visit of needOutcome ?? []) {
      if (blockedAccountIds.has(visit.account_id)) continue;
      const nowIso = new Date().toISOString();
      await admin
        .from('site_visits')
        .update({ outcome_prompted_at: nowIso })
        .eq('id', visit.id);

      const contactRel = Array.isArray(visit.contacts)
        ? visit.contacts[0]
        : visit.contacts;
      const propRel = Array.isArray(visit.properties)
        ? visit.properties[0]
        : visit.properties;
      const contactLabel =
        contactRel?.name || contactRel?.phone || 'your buyer';
      const propLabel = propRel?.title || 'the site visit';

      const title = `Log outcome: ${contactLabel}`;
      const body = `How did the site visit at ${propLabel} go? Tap to log buyer interest.`;
      const deepLink = `/site-visits?outcome=${visit.id}`;

      if (visit.assigned_agent_id) {
        await admin.from('notifications').insert({
          account_id: visit.account_id,
          user_id: visit.assigned_agent_id,
          type: 'visit_outcome',
          contact_id: visit.contact_id ?? null,
          title,
          body,
        });
        await sendPushToUser(visit.assigned_agent_id as string, {
          title,
          body,
          url: deepLink,
        });
      } else {
        await sendPushToAccount(visit.account_id, {
          title,
          body,
          url: deepLink,
        });
      }
      promptedOutcomes++;
    }
  } catch (err) {
    console.warn('[cron/site-visits] outcome prompt warning:', err);
  }

  return NextResponse.json({
    success: true,
    processed24h: visits24h?.length || 0,
    processed2h: visits2h?.length || 0,
    processedNoShows: noShows?.length || 0,
    promptedOutcomes,
  });
}
