import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { runAutomationsForTrigger } from '@/lib/automations/engine';
import { verifyCronAuth } from '@/lib/cron/auth';
import { isSubscriptionBlocked } from '@/lib/billing/entitlements';
import { sendPushToUser } from '@/lib/push';

export async function GET(request: Request) {
  if (!verifyCronAuth(request)) {
    return new Response('Unauthorized', { status: 401 });
  }

  const db = supabaseAdmin();
  let processed = 0;
  let stale = 0;
  let skipped = 0;

  try {
    const fortyEightHoursAgo = new Date(
      Date.now() - 48 * 60 * 60 * 1000
    ).toISOString();

    // Step 1: Resolve early-stage IDs (position <= 1 or standard New/Contacted names
    // so renamed custom pipeline stages still participate in stale-lead checks).
    const { data: earlyStages, error: stageErr } = await db
      .from('pipeline_stages')
      .select('id, name, position')
      .or('position.lte.1,name.in.(New,Contacted,"New Lead")');

    if (stageErr) {
      console.error('[cron/stale-leads] Failed to fetch stage ids', stageErr);
      return NextResponse.json({ error: stageErr.message }, { status: 500 });
    }

    let accountIds: string[] = [];
    const blockedAccountIds = new Set<string>();

    const earlyStageIds = (earlyStages || []).map((s: { id: string }) => s.id);

    // Step 2: Fetch OPEN deals in early stages with no activity for 48h+.
    const { data: staleDeals, error: dealsErr } =
      earlyStageIds.length > 0
        ? await db
            .from('deals')
            .select(
              'id, title, account_id, contact_id, stage_id, assigned_to, assignee:profiles!deals_assigned_to_fkey(user_id), contact:contacts(id, name, conversations(assigned_agent_id))'
            )
            .eq('status', 'open')
            .lt('last_activity_at', fortyEightHoursAgo)
            .in('stage_id', earlyStageIds)
        : { data: [], error: null };

    if (dealsErr) {
      console.error('[cron/stale-leads] Failed to fetch deals', dealsErr);
      return NextResponse.json({ error: dealsErr.message }, { status: 500 });
    }

    if (staleDeals && staleDeals.length > 0) {
      processed = staleDeals.length;

      // Skip paused, canceled, past_due, or expired-trialing accounts so
      // suspended tenants incur zero notifications/automations.
      accountIds = Array.from(
        new Set(
          staleDeals
            .map((d: { account_id?: string }) => d.account_id)
            .filter((id): id is string => Boolean(id))
        )
      );
      if (accountIds.length > 0) {
        const { data: acctRows } = await db
          .from('accounts')
          .select('id, subscription_status, current_period_end')
          .in('id', accountIds);
        for (const acc of acctRows ?? []) {
          if (
            isSubscriptionBlocked(
              acc.subscription_status as string | null,
              acc.current_period_end as string | null
            )
          ) {
            blockedAccountIds.add(acc.id as string);
          }
        }
      }

      // Deduplicate against open stale-lead tasks so daily cron runs do not
      // create repeated follow-up tasks and notifications for the same lead.
      const contactIds = Array.from(
        new Set(
          staleDeals
            .map((d: { contact_id?: string | null }) => d.contact_id)
            .filter((id): id is string => Boolean(id))
        )
      );
      const existingStaleContactKeys = new Set<string>();
      const existingStaleTitleKeys = new Set<string>();
      if (contactIds.length > 0) {
        const { data: openTasks } = await db
          .from('tasks')
          .select('account_id, contact_id, title')
          .in('contact_id', contactIds)
          .eq('done', false)
          .ilike('title', 'Follow up:%no activity for 2+ days%');
        for (const task of openTasks ?? []) {
          if (task.account_id && task.contact_id) {
            existingStaleContactKeys.add(
              `${task.account_id}:${task.contact_id}`
            );
          }
        }
      } else {
        const { data: openNullContactTasks } = await db
          .from('tasks')
          .select('account_id, title')
          .in('account_id', accountIds)
          .is('contact_id', null)
          .eq('done', false)
          .ilike('title', 'Follow up:%no activity for 2+ days%');
        for (const task of openNullContactTasks ?? []) {
          if (task.account_id && task.title) {
            existingStaleTitleKeys.add(`${task.account_id}:${task.title}`);
          }
        }
      }

      for (const deal of staleDeals) {
        if (blockedAccountIds.has(deal.account_id)) continue;
        const contactObj = Array.isArray(deal.contact)
          ? deal.contact[0]
          : deal.contact;

        const contactName = contactObj?.name || 'Unknown Contact';
        const taskTitle = `Follow up: ${contactName} — no activity for 2+ days`;
        const dedupeKey = deal.contact_id
          ? `${deal.account_id}:${deal.contact_id}`
          : null;
        const titleKey = `${deal.account_id}:${taskTitle}`;
        if (
          (dedupeKey && existingStaleContactKeys.has(dedupeKey)) ||
          (!dedupeKey && existingStaleTitleKeys.has(titleKey))
        ) {
          skipped++;
          continue;
        }

        // Resolve user_id from the joined profile (deals.assigned_to is profiles.id).
        // tasks.assigned_to and notifications.user_id both require user_id.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const dealAssignee = (deal as any).assignee;
        const dealAgentUserId: string | null = Array.isArray(dealAssignee)
          ? (dealAssignee[0]?.user_id ?? null)
          : (dealAssignee?.user_id ?? null);

        // Fall back to conversation assignee (already user_id) for legacy data
        const conversations = Array.isArray(contactObj?.conversations)
          ? contactObj?.conversations
          : [contactObj?.conversations];
        const convAgentId = conversations.find(
          (c: { assigned_agent_id?: string | null }) => c?.assigned_agent_id
        )?.assigned_agent_id;
        const agentId = dealAgentUserId ?? convAgentId ?? null;

        if (agentId) {
          stale++;
          if (dedupeKey) {
            existingStaleContactKeys.add(dedupeKey);
          } else {
            existingStaleTitleKeys.add(titleKey);
          }

          // (a) Create a follow-up task.
          const { error: taskErr } = await db.from('tasks').insert({
            account_id: deal.account_id,
            contact_id: deal.contact_id,
            title: taskTitle,
            due_at: new Date().toISOString(),
            assigned_to: agentId,
            created_by: agentId,
          });
          if (taskErr) {
            console.error(
              '[cron/stale-leads] task insert failed:',
              taskErr.message
            );
          }

          // (b) Notify the assigned agent.
          await db.from('notifications').insert({
            account_id: deal.account_id,
            user_id: agentId,
            type: 'conversation_assigned',
            contact_id: deal.contact_id,
            title: `Follow up: ${contactName} — no activity for 2+ days`,
            body: `Deal: ${deal.title}`,
          });

          // (c) Notify admins (deduplicated — skip if admin is the agent).
          const { data: admins } = await db
            .from('profiles')
            .select('user_id')
            .eq('account_id', deal.account_id)
            .in('account_role', ['owner', 'admin']);

          if (admins) {
            const adminNotifs = admins
              .filter((a: { user_id: string }) => a.user_id !== agentId)
              .map((a: { user_id: string }) => ({
                account_id: deal.account_id,
                user_id: a.user_id,
                type: 'conversation_assigned' as const,
                contact_id: deal.contact_id,
                title: `Stale Lead Alert: ${contactName}`,
                body: `No activity for 2+ days. Deal: ${deal.title}`,
              }));
            if (adminNotifs.length > 0) {
              await db.from('notifications').insert(adminNotifs);
            }
          }

          if (deal.contact_id) {
            await runAutomationsForTrigger({
              accountId: deal.account_id,
              triggerType: 'stale_lead',
              contactId: deal.contact_id,
              context: {
                vars: {
                  name: contactName,
                  deal_title: deal.title,
                },
              },
            }).catch((err) =>
              console.warn('[cron/stale-leads] automation warning:', err)
            );
          }
        } else if (deal.contact_id) {
          await runAutomationsForTrigger({
            accountId: deal.account_id,
            triggerType: 'stale_lead',
            contactId: deal.contact_id,
            context: {
              vars: {
                name: contactName,
                deal_title: deal.title,
              },
            },
          }).catch((err) =>
            console.warn('[cron/stale-leads] automation warning:', err)
          );
        }
      }
    }

    // Step 3: Process scheduled re-engagement reminders for lost deals where
    // `re_engage_on <= today` and `re_engaged_at IS NULL` (migration 151).
    let reEngaged = 0;
    try {
      const todayDateStr = new Date().toISOString().slice(0, 10);
      const { data: dueReEngage } = await db
        .from('deals')
        .select(
          'id, title, account_id, contact_id, assigned_to, assignee:profiles!deals_assigned_to_fkey(user_id), contact:contacts(id, name, conversations(assigned_agent_id))'
        )
        .eq('status', 'lost')
        .lte('re_engage_on', todayDateStr)
        .is('re_engaged_at', null)
        .limit(100);

      if (dueReEngage && dueReEngage.length > 0) {
        const reAccountIds = Array.from(
          new Set(
            dueReEngage
              .map((d: { account_id?: string }) => d.account_id)
              .filter((id): id is string => Boolean(id))
          )
        );
        const reBlocked = new Set<string>(blockedAccountIds);
        const missingIds = reAccountIds.filter(
          (id) => !reBlocked.has(id) && !accountIds.includes(id)
        );
        if (missingIds.length > 0) {
          const { data: extraAccs } = await db
            .from('accounts')
            .select('id, subscription_status, current_period_end')
            .in('id', missingIds);
          for (const acc of extraAccs ?? []) {
            if (
              isSubscriptionBlocked(
                acc.subscription_status as string | null,
                acc.current_period_end as string | null
              )
            ) {
              reBlocked.add(acc.id as string);
            }
          }
        }

        for (const deal of dueReEngage) {
          if (!deal.account_id || reBlocked.has(deal.account_id)) continue;
          const contactObj = Array.isArray(deal.contact)
            ? deal.contact[0]
            : deal.contact;
          const contactName = contactObj?.name || 'Lead';

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const dealAssignee = (deal as any).assignee;
          const dealAgentUserId: string | null = Array.isArray(dealAssignee)
            ? (dealAssignee[0]?.user_id ?? null)
            : (dealAssignee?.user_id ?? null);
          const conversations = Array.isArray(contactObj?.conversations)
            ? contactObj?.conversations
            : [contactObj?.conversations];
          const convAgentId = conversations.find(
            (c: { assigned_agent_id?: string | null }) => c?.assigned_agent_id
          )?.assigned_agent_id;
          const agentId = dealAgentUserId ?? convAgentId ?? null;

          const taskTitle = `Re-engage: ${contactName} — scheduled follow-up`;
          const pushUrl = deal.contact_id
            ? `/contacts?contactId=${deal.contact_id}`
            : '/pipelines';

          if (agentId) {
            await db.from('tasks').insert({
              account_id: deal.account_id,
              contact_id: deal.contact_id,
              title: taskTitle,
              due_at: new Date().toISOString(),
              assigned_to: agentId,
              created_by: agentId,
            });
            await db.from('notifications').insert({
              account_id: deal.account_id,
              user_id: agentId,
              type: 're_engage_due',
              contact_id: deal.contact_id,
              title: taskTitle,
              body: `Scheduled re-engagement due today for ${deal.title}`,
            });
            await sendPushToUser(agentId, {
              title: taskTitle,
              body: `Deal: ${deal.title}`,
              url: pushUrl,
            });
          } else {
            const { data: reAdmins } = await db
              .from('profiles')
              .select('user_id')
              .eq('account_id', deal.account_id)
              .in('account_role', ['owner', 'admin']);
            const adminUserIds = (reAdmins ?? [])
              .map((a: { user_id?: string | null }) => a.user_id)
              .filter((id): id is string => Boolean(id));
            if (adminUserIds.length > 0) {
              await db.from('tasks').insert({
                account_id: deal.account_id,
                contact_id: deal.contact_id,
                title: taskTitle,
                due_at: new Date().toISOString(),
                assigned_to: adminUserIds[0],
                created_by: adminUserIds[0],
              });
              await db.from('notifications').insert(
                adminUserIds.map((uid) => ({
                  account_id: deal.account_id,
                  user_id: uid,
                  type: 're_engage_due' as const,
                  contact_id: deal.contact_id,
                  title: taskTitle,
                  body: `Scheduled re-engagement due today for ${deal.title}`,
                }))
              );
              await Promise.allSettled(
                adminUserIds.map((uid) =>
                  sendPushToUser(uid, {
                    title: taskTitle,
                    body: `Deal: ${deal.title}`,
                    url: pushUrl,
                  })
                )
              );
            }
          }

          await db
            .from('deals')
            .update({ re_engaged_at: new Date().toISOString() })
            .eq('id', deal.id);
          reEngaged++;
        }
      }
    } catch (reErr) {
      console.warn('[cron/stale-leads] re-engagement pass warning:', reErr);
    }

    // Step 4: Expire overdue channel partner protection windows.
    let expiredCpRegistrations = 0;
    try {
      const nowIso = new Date().toISOString();
      const { data: expiredRows } = await db
        .from('cp_registrations')
        .update({ status: 'expired' })
        .eq('status', 'active')
        .lt('protection_expires_at', nowIso)
        .select('id');
      expiredCpRegistrations = Array.isArray(expiredRows)
        ? expiredRows.length
        : 0;
    } catch (cpErr) {
      console.warn(
        '[cron/stale-leads] cp_registrations expiry warning:',
        cpErr
      );
    }

    return NextResponse.json({
      processed,
      stale,
      skipped,
      reEngaged,
      expiredCpRegistrations,
    });
  } catch (error) {
    console.error('[cron/stale-leads] Error:', error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
