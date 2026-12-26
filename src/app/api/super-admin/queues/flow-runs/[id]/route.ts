import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { scrubSecrets } from '@/lib/super-admin/scrub';

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/super-admin/queues/flow-runs/[id]
 *
 * Inspect a single `flow_runs` record and its chronological
 * `flow_run_events` timeline (strictly scrubbed of secrets).
 */
export async function GET(_request: Request, { params }: Params) {
  try {
    const { admin } = await requireSuperAdmin();
    const { id } = await params;

    const [{ data: run, error: runErr }, { data: events, error: evErr }] =
      await Promise.all([
        admin
          .from('flow_runs')
          .select(
            'id, flow_id, account_id, contact_id, conversation_id, status, current_node_key, reprompt_count, end_reason, vars, started_at, last_advanced_at, ended_at, flow:flows(name)'
          )
          .eq('id', id)
          .maybeSingle(),
        admin
          .from('flow_run_events')
          .select('id, flow_run_id, event_type, node_key, payload, created_at')
          .eq('flow_run_id', id)
          .order('created_at', { ascending: true })
          .limit(200),
      ]);

    if (runErr || evErr) {
      console.error(
        '[super-admin/queues/flow-runs/[id] GET] error:',
        runErr ?? evErr
      );
      return NextResponse.json(
        { error: 'Failed to load flow run events' },
        { status: 500 }
      );
    }

    if (!run) {
      return NextResponse.json(
        { error: 'Flow run not found' },
        { status: 404 }
      );
    }

    const flowObj = Array.isArray(run.flow) ? run.flow[0] : run.flow;

    return NextResponse.json(
      scrubSecrets({
        flow_run: {
          id: run.id,
          flow_id: run.flow_id,
          flow_name: (flowObj as { name?: string } | null)?.name ?? null,
          account_id: run.account_id,
          contact_id: run.contact_id,
          conversation_id: run.conversation_id,
          status: run.status,
          current_node_key: run.current_node_key,
          reprompt_count: run.reprompt_count,
          end_reason: run.end_reason,
          vars: run.vars,
          started_at: run.started_at,
          last_advanced_at: run.last_advanced_at,
          ended_at: run.ended_at,
        },
        events: events ?? [],
      })
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
