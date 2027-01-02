import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { canManageLead } from '@/lib/auth/roles';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { SiteVisitOutcomeEnum } from '@/lib/schemas/site-visit';

const OutcomeSchema = z.object({
  outcome: SiteVisitOutcomeEnum,
  feedback: z.string().trim().max(2000).nullable().optional(),
  advance_deal: z.boolean().optional(),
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

    const { outcome, feedback = null, advance_deal = false } = parsed.data;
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

    let dealAdvanced = false;
    if (advance_deal && visit.contact_id && outcome !== 'no_show') {
      const { data: openDeal } = await admin
        .from('deals')
        .select('id, pipeline_id, stage_id')
        .eq('account_id', ctx.accountId)
        .eq('contact_id', visit.contact_id)
        .eq('status', 'open')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (openDeal) {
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
            await admin
              .from('deals')
              .update({
                stage_id: targetStage.id,
                last_activity_at: nowIso,
                updated_at: nowIso,
              })
              .eq('id', openDeal.id);
            dealAdvanced = true;
          }
        }
      }
    }

    return NextResponse.json({ visit: updatedVisit, dealAdvanced });
  } catch (err) {
    return toErrorResponse(err);
  }
}
