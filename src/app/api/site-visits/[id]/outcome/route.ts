import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { canManageLead } from '@/lib/auth/roles';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { SiteVisitOutcomeEnum } from '@/lib/schemas/site-visit';
import { dispatchWebhookEvent } from '@/lib/webhooks/deliver';

const OutcomeSchema = z.object({
  outcome: SiteVisitOutcomeEnum,
  feedback: z.string().trim().max(2000).nullable().optional(),
  advance_deal: z.boolean().optional(),
  create_deal: z.boolean().optional(),
  follow_up_at: z.string().datetime({ offset: true }).nullable().optional(),
});

/**
 * POST /api/site-visits/[id]/outcome (agent+)
 *
 * Logs structured post-visit feedback (`hot`, `warm`, `cold`, `not_interested`,
 * `no_show`), marks the visit `completed` (or `no_show`), closes its linked
 * follow-up task, optionally appends a note to `contact_notes`, and advances
 * any open deal to the next stage when requested.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireRole('agent');
    const { id } = await params;
    const body = await request.json().catch(() => null);
    const parsed = OutcomeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid outcome payload' },
        { status: 400 }
      );
    }

    const {
      outcome,
      feedback = null,
      advance_deal = false,
      create_deal = false,
      follow_up_at,
    } = parsed.data;
    const admin = supabaseAdmin();

    const { data: visit, error: visitErr } = await admin
      .from('site_visits')
      .select(
        'id, account_id, contact_id, property_id, assigned_agent_id, status'
      )
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .maybeSingle();

    if (visitErr || !visit) {
      return NextResponse.json(
        { error: 'Site visit not found' },
        { status: 404 }
      );
    }

    let assignedAgent = (visit.assigned_agent_id as string | null) ?? null;
    if (!assignedAgent && visit.contact_id) {
      const { data: conv } = await admin
        .from('conversations')
        .select('assigned_agent_id')
        .eq('account_id', ctx.accountId)
        .eq('contact_id', visit.contact_id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      assignedAgent = (conv?.assigned_agent_id as string | null) ?? null;
    }

    if (!canManageLead(ctx.role, assignedAgent, ctx.userId)) {
      return NextResponse.json(
        { error: 'Forbidden: visit is assigned to another agent' },
        { status: 403 }
      );
    }

    const nowIso = new Date().toISOString();
    const nextStatus = outcome === 'no_show' ? 'no_show' : 'completed';

    const { data: updatedVisit, error: updateErr } = await admin
      .from('site_visits')
      .update({
        status: nextStatus,
        outcome,
        outcome_feedback: feedback || null,
        outcome_logged_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', visit.id)
      .select('*')
      .single();

    if (updateErr) {
      console.error('[site-visits/outcome] update error:', updateErr);
      return NextResponse.json(
        { error: 'Failed to save visit outcome' },
        { status: 500 }
      );
    }

    // Close linked site-visit task if present
    await admin
      .from('tasks')
      .update({ done: true, done_at: nowIso, updated_at: nowIso })
      .eq('site_visit_id', visit.id)
      .eq('done', false);

    // Log feedback onto contact_notes for unified timeline visibility
    if (visit.contact_id) {
      const label = outcome.replace(/_/g, ' ').toUpperCase();
      const noteText = feedback
        ? `Site Visit Outcome (${label}): ${feedback}`
        : `Site Visit Outcome logged: ${label}`;
      await admin.from('contact_notes').insert({
        account_id: ctx.accountId,
        contact_id: visit.contact_id,
        user_id: ctx.userId,
        note_text: noteText,
      });
    }

    // Create next follow-up task cleanly (explicit follow_up_at, or smart default on hot/warm/no_show)
    let followUpTaskCreated = false;
    if (visit.contact_id && follow_up_at !== null) {
      const resolvedDueAt =
        follow_up_at ??
        (outcome === 'hot' || outcome === 'no_show'
          ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
          : outcome === 'warm'
            ? new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString()
            : null);

      if (resolvedDueAt) {
        try {
          const { data: contactRow } = await admin
            .from('contacts')
            .select('name, phone')
            .eq('id', visit.contact_id)
            .maybeSingle();
          const contactLabel =
            (
              contactRow as {
                name?: string | null;
                phone?: string | null;
              } | null
            )?.name ||
            (contactRow as { phone?: string | null } | null)?.phone ||
            'buyer';
          const followTitle =
            outcome === 'no_show'
              ? `Re-schedule missed visit: ${contactLabel}`
              : `Follow up post-visit (${outcome.replace(/_/g, ' ')}): ${contactLabel}`;

          const tasksTable = admin.from('tasks') as unknown as {
            insert?: (
              row: Record<string, unknown>
            ) => Promise<{ error?: unknown }>;
          };
          if (typeof tasksTable.insert === 'function') {
            await tasksTable.insert({
              account_id: ctx.accountId,
              contact_id: visit.contact_id,
              site_visit_id: visit.id,
              title: followTitle,
              due_at: resolvedDueAt,
              assigned_to: assignedAgent ?? ctx.userId,
              created_by: ctx.userId,
              done: false,
            });
            followUpTaskCreated = true;
          }
        } catch (taskErr) {
          console.warn(
            '[site-visits/outcome] follow-up task warning:',
            taskErr
          );
        }
      }
    }

    let dealAdvanced = false;
    let dealCreated = false;
    if (
      (advance_deal || create_deal) &&
      visit.contact_id &&
      outcome !== 'no_show' &&
      outcome !== 'not_interested'
    ) {
      const { data: openDeal } = await admin
        .from('deals')
        .select('id, pipeline_id, stage_id, property_id, value, commission_pct')
        .eq('account_id', ctx.accountId)
        .eq('contact_id', visit.contact_id)
        .eq('status', 'open')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (openDeal) {
        const dealUpdates: Record<string, unknown> = {};

        // Backfill linked property / value / commission if the deal was auto-seeded
        // on contact creation without a property attached yet.
        if (
          !(openDeal as { property_id?: string | null }).property_id &&
          visit.property_id
        ) {
          dealUpdates.property_id = visit.property_id;
          const { data: linkedProp } = await admin
            .from('properties')
            .select('price, commission_pct')
            .eq('id', visit.property_id)
            .maybeSingle();
          const lp = linkedProp as {
            price?: number | null;
            commission_pct?: number | null;
          } | null;
          if (
            lp?.price != null &&
            !(Number((openDeal as { value?: number | null }).value) > 0)
          ) {
            dealUpdates.value = lp.price;
          }
          if (
            lp?.commission_pct != null &&
            (openDeal as { commission_pct?: number | null }).commission_pct ==
              null
          ) {
            dealUpdates.commission_pct = lp.commission_pct;
          }
        }

        if (advance_deal) {
          const { data: stages } = await admin
            .from('pipeline_stages')
            .select('id, name, position')
            .eq('pipeline_id', openDeal.pipeline_id)
            .order('position', { ascending: true });

          if (stages && stages.length > 0) {
            const curIdx = stages.findIndex((s) => s.id === openDeal.stage_id);
            const negStage = stages.find((s) =>
              String(s.name).toLowerCase().includes('negotiation')
            );
            const targetStage =
              negStage &&
              curIdx !== -1 &&
              stages.findIndex((s) => s.id === negStage.id) > curIdx
                ? negStage
                : curIdx !== -1 && curIdx + 1 < stages.length
                  ? stages[curIdx + 1]
                  : null;

            if (targetStage && targetStage.id !== openDeal.stage_id) {
              dealUpdates.stage_id = targetStage.id;
              dealAdvanced = true;
            }
          }
        }

        if (Object.keys(dealUpdates).length > 0) {
          dealUpdates.last_activity_at = nowIso;
          dealUpdates.updated_at = nowIso;
          await admin.from('deals').update(dealUpdates).eq('id', openDeal.id);
        }
      } else if (outcome === 'hot' || outcome === 'warm') {
        try {
          const { data: pipeline } = await admin
            .from('pipelines')
            .select('id')
            .eq('account_id', ctx.accountId)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();

          if (pipeline?.id) {
            const { data: stages } = await admin
              .from('pipeline_stages')
              .select('id, name, position')
              .eq('pipeline_id', pipeline.id)
              .order('position', { ascending: true });

            if (stages && stages.length > 0) {
              const visitStage = stages.find((s) =>
                /visit|negotiation|qualif/i.test(String(s.name))
              );
              const chosenStage = visitStage ?? stages[1] ?? stages[0];

              const [propRes, contactRes, profileRes] = await Promise.all([
                visit.property_id
                  ? admin
                      .from('properties')
                      .select('title, price, commission_pct')
                      .eq('id', visit.property_id)
                      .maybeSingle()
                  : Promise.resolve({ data: null }),
                admin
                  .from('contacts')
                  .select('name, phone')
                  .eq('id', visit.contact_id)
                  .maybeSingle(),
                admin
                  .from('profiles')
                  .select('id')
                  .eq('account_id', ctx.accountId)
                  .eq('user_id', assignedAgent ?? ctx.userId)
                  .maybeSingle(),
              ]);

              const prop = propRes.data as {
                title?: string | null;
                price?: number | null;
                commission_pct?: number | null;
              } | null;
              const contactRow = contactRes.data as {
                name?: string | null;
                phone?: string | null;
              } | null;
              const ownerLabel =
                contactRow?.name || contactRow?.phone || 'Buyer';
              const dealTitle = prop?.title
                ? `${ownerLabel} — ${prop.title}`
                : `Site Visit Deal — ${ownerLabel}`;

              const dealsTable = admin.from('deals') as unknown as {
                insert?: (
                  row: Record<string, unknown>
                ) => Promise<{ error?: unknown }>;
              };
              if (typeof dealsTable.insert === 'function') {
                const { error: dealInsertErr } = await dealsTable.insert({
                  account_id: ctx.accountId,
                  user_id: assignedAgent ?? ctx.userId,
                  contact_id: visit.contact_id,
                  property_id: visit.property_id ?? null,
                  pipeline_id: pipeline.id,
                  stage_id: chosenStage.id,
                  title: dealTitle,
                  value: prop?.price ?? 0,
                  commission_pct: prop?.commission_pct ?? null,
                  assigned_to:
                    (profileRes.data as { id?: string } | null)?.id ?? null,
                  status: 'open',
                  last_activity_at: nowIso,
                });
                if (!dealInsertErr) {
                  dealCreated = true;
                }
              }
            }
          }
        } catch (dealErr) {
          console.warn('[site-visits/outcome] deal create warning:', dealErr);
        }
      }
    }

    void dispatchWebhookEvent(
      admin,
      ctx.accountId,
      'site_visit.outcome_logged',
      {
        site_visit_id: visit.id,
        contact_id: visit.contact_id,
        property_id: visit.property_id,
        outcome,
        feedback: feedback || null,
        status: nextStatus,
        deal_advanced: dealAdvanced,
        deal_created: dealCreated,
        outcome_logged_at: nowIso,
      }
    ).catch(() => {});

    return NextResponse.json({
      visit: updatedVisit,
      dealAdvanced,
      dealCreated,
      followUpTaskCreated,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
