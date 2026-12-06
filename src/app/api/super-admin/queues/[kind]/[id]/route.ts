import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { recordSuperAdminAudit } from '@/lib/super-admin/audit';
import {
  BroadcastError,
  deliverBroadcast,
  finalizeBroadcastStatus,
} from '@/lib/whatsapp/broadcast-core';
import {
  claimBroadcastDelivery,
  markBroadcastSending,
  planBroadcastResume,
  releaseBroadcastDelivery,
  RESUME_SCOPES,
  type ResumeScope,
} from '@/lib/whatsapp/broadcast-resume';

const ActionBodySchema = z.object({
  action: z.enum([
    'requeue',
    'reset_draft',
    'mark_failed',
    'resume',
    'force_end',
    'retry_now',
    'reenable',
  ]),
  scope: z.enum(['pending', 'failed', 'all']).optional(),
});

const SUPPORTED_KINDS = new Set([
  'social_post',
  'broadcast',
  'flow_run',
  'automation_pending',
  'webhook_endpoint',
]);

type Params = { params: Promise<{ kind: string; id: string }> };

/**
 * POST /api/super-admin/queues/[kind]/[id]
 *
 * Safe, Zod-validated remediation actions for stuck/failed tenant queues:
 *   - `social_post`: `requeue` | `reset_draft`
 *   - `broadcast`: `mark_failed` | `resume` (claims delivery lock & fans out in `after()`)
 *   - `flow_run`: `force_end` (sets `timed_out` + `super_admin_terminated`, freeing `idx_one_active_run_per_contact`)
 *   - `automation_pending`: `retry_now` | `mark_failed`
 *   - `webhook_endpoint`: `reenable` (resets `is_active = true`, `failure_count = 0`)
 */
export async function POST(request: Request, { params }: Params) {
  let claimedBroadcastId: string | null = null;

  try {
    const { admin, userId, email } = await requireSuperAdmin();
    const { kind, id } = await params;

    if (!SUPPORTED_KINDS.has(kind)) {
      return NextResponse.json(
        { error: `Unsupported queue kind: ${kind}` },
        { status: 400 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = ActionBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid action payload' },
        { status: 400 }
      );
    }

    const { action, scope } = parsed.data;
    const nowIso = new Date().toISOString();

    if (kind === 'social_post') {
      if (action !== 'requeue' && action !== 'reset_draft') {
        return NextResponse.json(
          { error: `Invalid action '${action}' for social_post` },
          { status: 400 }
        );
      }

      const patch =
        action === 'requeue'
          ? {
              status: 'scheduled',
              scheduled_at: nowIso,
              failure_reason: null,
            }
          : {
              status: 'draft',
              scheduled_at: null,
              failure_reason: null,
            };

      const { data, error } = await admin
        .from('social_posts')
        .update(patch)
        .eq('id', id)
        .select('id, account_id, status, scheduled_at')
        .maybeSingle();

      if (error) {
        return NextResponse.json(
          { error: 'Failed to update social post' },
          { status: 500 }
        );
      }
      if (!data) {
        return NextResponse.json(
          { error: 'Social post not found' },
          { status: 404 }
        );
      }
      await recordSuperAdminAudit({
        admin,
        operatorUserId: userId,
        operatorEmail: email,
        action: 'queue.remediated',
        targetAccountId: data.account_id,
        targetEntity: kind,
        targetId: id,
        metadata: { remediation_action: action },
        request,
      });
      return NextResponse.json({ success: true, kind, item: data });
    }

    if (kind === 'broadcast') {
      if (action === 'mark_failed') {
        const { data, error } = await admin
          .from('broadcasts')
          .update({
            status: 'failed',
            delivery_locked_at: null,
            updated_at: nowIso,
          })
          .eq('id', id)
          .select('id, account_id, status')
          .maybeSingle();

        if (error) {
          return NextResponse.json(
            { error: 'Failed to update broadcast' },
            { status: 500 }
          );
        }
        if (!data) {
          return NextResponse.json(
            { error: 'Broadcast not found' },
            { status: 404 }
          );
        }
        await recordSuperAdminAudit({
          admin,
          operatorUserId: userId,
          operatorEmail: email,
          action: 'queue.remediated',
          targetAccountId: data.account_id,
          targetEntity: kind,
          targetId: id,
          metadata: { remediation_action: action },
          request,
        });
        return NextResponse.json({ success: true, kind, item: data });
      }

      if (action === 'resume') {
        const { data: broadcast, error: fetchErr } = await admin
          .from('broadcasts')
          .select('id, account_id, status')
          .eq('id', id)
          .maybeSingle();

        if (fetchErr) {
          return NextResponse.json(
            { error: 'Failed to load broadcast' },
            { status: 500 }
          );
        }
        if (!broadcast) {
          return NextResponse.json(
            { error: 'Broadcast not found' },
            { status: 404 }
          );
        }

        const claimed = await claimBroadcastDelivery(
          admin,
          broadcast.account_id,
          id
        );
        if (!claimed) {
          return NextResponse.json(
            {
              error:
                'A delivery pass is already running for this broadcast. Wait for it to finish before resuming again.',
            },
            { status: 409 }
          );
        }
        claimedBroadcastId = id;

        const resumeScope: ResumeScope =
          scope && RESUME_SCOPES.includes(scope)
            ? scope
            : broadcast.status === 'failed'
              ? 'all'
              : 'pending';

        try {
          const { plan, remaining, unsendable } = await planBroadcastResume(
            admin,
            broadcast.account_id,
            id,
            resumeScope
          );

          await markBroadcastSending(admin, id);
          claimedBroadcastId = null;

          after(async () => {
            try {
              await deliverBroadcast(admin, plan);
            } catch (err) {
              console.error(
                '[super-admin/queues broadcast resume] delivery threw:',
                err instanceof Error ? err.message : err
              );
              await finalizeBroadcastStatus(admin, id).catch(() => {});
            } finally {
              await releaseBroadcastDelivery(admin, id);
            }
          });

          await recordSuperAdminAudit({
            admin,
            operatorUserId: userId,
            operatorEmail: email,
            action: 'queue.remediated',
            targetAccountId: broadcast.account_id,
            targetEntity: kind,
            targetId: id,
            metadata: {
              remediation_action: action,
              scope: resumeScope,
              resuming: plan.planned.length,
            },
            request,
          });

          return NextResponse.json(
            {
              success: true,
              kind,
              broadcast_id: id,
              scope: resumeScope,
              resuming: plan.planned.length,
              remaining,
              unsendable,
            },
            { status: 202 }
          );
        } catch (planErr) {
          if (claimedBroadcastId) {
            await releaseBroadcastDelivery(admin, claimedBroadcastId).catch(
              () => {}
            );
            claimedBroadcastId = null;
          }
          if (planErr instanceof BroadcastError) {
            return NextResponse.json(
              { error: planErr.message, code: planErr.code },
              { status: planErr.status }
            );
          }
          throw planErr;
        }
      }

      return NextResponse.json(
        { error: `Invalid action '${action}' for broadcast` },
        { status: 400 }
      );
    }

    if (kind === 'flow_run') {
      if (action !== 'force_end') {
        return NextResponse.json(
          { error: `Invalid action '${action}' for flow_run` },
          { status: 400 }
        );
      }

      const { data, error } = await admin
        .from('flow_runs')
        .update({
          status: 'timed_out',
          ended_at: nowIso,
          end_reason: 'super_admin_terminated',
        })
        .eq('id', id)
        .select('id, account_id, status, end_reason, ended_at')
        .maybeSingle();

      if (error) {
        return NextResponse.json(
          { error: 'Failed to terminate flow run' },
          { status: 500 }
        );
      }
      if (!data) {
        return NextResponse.json(
          { error: 'Flow run not found' },
          { status: 404 }
        );
      }

      // Best-effort timeline event so tenant flow run history records why it stopped.
      await admin
        .from('flow_run_events')
        .insert({
          flow_run_id: id,
          event_type: 'timeout',
          payload: { reason: 'super_admin_terminated' },
        })
        .then(({ error: evErr }) => {
          if (evErr) {
            console.warn(
              '[super-admin/queues flow_run] event insert warning:',
              evErr.message
            );
          }
        });

      await recordSuperAdminAudit({
        admin,
        operatorUserId: userId,
        operatorEmail: email,
        action: 'queue.remediated',
        targetAccountId: data.account_id,
        targetEntity: kind,
        targetId: id,
        metadata: { remediation_action: action },
        request,
      });

      return NextResponse.json({ success: true, kind, item: data });
    }

    if (kind === 'automation_pending') {
      if (action !== 'retry_now' && action !== 'mark_failed') {
        return NextResponse.json(
          { error: `Invalid action '${action}' for automation_pending` },
          { status: 400 }
        );
      }

      const patch =
        action === 'retry_now'
          ? { status: 'pending', run_at: nowIso }
          : { status: 'failed' };

      const { data, error } = await admin
        .from('automation_pending_executions')
        .update(patch)
        .eq('id', id)
        .select('id, account_id, status, run_at')
        .maybeSingle();

      if (error) {
        return NextResponse.json(
          { error: 'Failed to update pending automation' },
          { status: 500 }
        );
      }
      if (!data) {
        return NextResponse.json(
          { error: 'Pending automation not found' },
          { status: 404 }
        );
      }
      await recordSuperAdminAudit({
        admin,
        operatorUserId: userId,
        operatorEmail: email,
        action: 'queue.remediated',
        targetAccountId: data.account_id,
        targetEntity: kind,
        targetId: id,
        metadata: { remediation_action: action },
        request,
      });
      return NextResponse.json({ success: true, kind, item: data });
    }

    // kind === 'webhook_endpoint'
    if (action !== 'reenable') {
      return NextResponse.json(
        { error: `Invalid action '${action}' for webhook_endpoint` },
        { status: 400 }
      );
    }

    const { data, error } = await admin
      .from('webhook_endpoints')
      .update({ is_active: true, failure_count: 0 })
      .eq('id', id)
      .select('id, account_id, is_active, failure_count')
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: 'Failed to re-enable webhook endpoint' },
        { status: 500 }
      );
    }
    if (!data) {
      return NextResponse.json(
        { error: 'Webhook endpoint not found' },
        { status: 404 }
      );
    }

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail: email,
      action: 'queue.remediated',
      targetAccountId: data.account_id,
      targetEntity: kind,
      targetId: id,
      metadata: { remediation_action: action },
      request,
    });

    return NextResponse.json({ success: true, kind, item: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
