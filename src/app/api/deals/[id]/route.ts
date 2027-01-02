import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { canMoveDeal, canManageMembers } from '@/lib/auth/roles';
import { DealPatchSchema } from '@/lib/schemas/deal';
import { dispatchWebhookEvent } from '@/lib/webhooks/deliver';
import type { DealStatus } from '@/types';

/**
 * PATCH /api/deals/[id]
 *
 * Handles four distinct update cases:
 *   1. Stage move (stage_id only) — agents moving a card on the board.
 *   2. Status change (status only or status + lost metadata) — Mark as Won/Lost/Reopen.
 *   3. Full field edit (title, value, contact, notes, etc.) — from the deal form.
 *   4. Any combination of the above in one call.
 *
 * Security:
 *   - Requires at least 'agent' role.
 *   - canMoveDeal() enforces that an agent can only edit their own deals
 *     (deals assigned to them or whose linked conversation is theirs).
 *     Admins/owners bypass this check.
 *
 * Lifecycle semantics (enforced server-side, not trusted from client):
 *   - When status → 'won' or 'lost': closed_at is frozen to NOW() if not
 *     already set. If reverting (status → 'open'): closed_at is cleared
 *     and reopened_count is incremented.
 *   - When status → 'lost': lost_from_stage_id is captured from the
 *     deal's current stage_id (never from the request body, so the client
 *     cannot fake the snapshot).
 *   - last_activity_at is always bumped to NOW() on any PATCH.
 *   - stage_id changes are blocked for non-open deals to prevent board
 *     pollution if a closed deal somehow leaks onto the UI.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let ctx;
  try {
    ctx = await requireRole('agent');
  } catch (err) {
    return toErrorResponse(err);
  }

  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = DealPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'INVALID_DEAL_PAYLOAD',
        message: parsed.error.issues[0]?.message ?? 'Invalid deal payload',
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }
  const validated = parsed.data;

  // deals.assigned_to stores profiles.id — join to resolve the agent's user_id
  // so canMoveDeal can compare against ctx.userId (auth UUID).
  const { data: deal, error: dealError } = await supabaseAdmin()
    .from('deals')
    .select(
      'assigned_to, contact_id, property_id, title, stage_id, status, closed_at, reopened_count, value, won_value, commission_pct, commission_amount, commission_status, assignee:profiles!deals_assigned_to_fkey(user_id)'
    )
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .single<{
      assigned_to: string | null;
      contact_id: string | null;
      property_id: string | null;
      title: string;
      stage_id: string;
      status: string | null;
      closed_at: string | null;
      reopened_count: number;
      value: number | null;
      won_value: number | null;
      commission_pct: number | null;
      commission_amount: number | null;
      commission_status: string | null;
      assignee: { user_id: string }[] | { user_id: string } | null;
    }>();

  if (dealError || !deal) {
    return NextResponse.json({ error: 'Deal not found' }, { status: 404 });
  }

  const { data: conv } = await supabaseAdmin()
    .from('conversations')
    .select('assigned_agent_id')
    .eq('contact_id', deal.contact_id)
    .order('last_message_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  // Resolve the deal assignee's user_id from the joined profile
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const assigneeProfile = (deal as any).assignee;
  const dealAssigneeUserId: string | null = Array.isArray(assigneeProfile)
    ? (assigneeProfile[0]?.user_id ?? null)
    : (assigneeProfile?.user_id ?? null);

  if (
    !canMoveDeal(
      ctx.role,
      dealAssigneeUserId,
      conv?.assigned_agent_id,
      ctx.userId
    )
  ) {
    return NextResponse.json(
      {
        error: 'DEAL_NOT_YOURS',
        message:
          'You can only move your own deals. Ask your admin to reassign it first.',
      },
      { status: 403 }
    );
  }

  // ── Lifecycle field management ─────────────────────────────────────────
  // These fields are computed server-side; client values for them are
  // stripped (except lost_reason_id / lost_note which the client supplies).

  const incomingStatus = validated.status;
  const currentStatus = deal.status as DealStatus | undefined;

  // Build the safe update payload from the allowed client fields
  const {
    // lifecycle fields the client is allowed to set
    status: _statusRaw, // captured as incomingStatus above — not used here directly
    lost_reason_id,
    lost_note,
    re_engage_on,
    won_value,
    token_amount,
    commission_pct,
    commission_amount,
    commission_status,
    channel_partner_name,
    property_id,
    // regular fields
    title,
    value,
    currency,
    contact_id,
    pipeline_id,
    notes,
    expected_close_date,
    assigned_to,
    stage_id: incomingStageId,
  } = validated;
  void _statusRaw; // acknowledged via incomingStatus

  // Block stage moves for non-open deals: a closed deal card should not
  // appear on the board, so dragging it is already impossible in the UI.
  // Guard here in case of direct API calls.
  if (
    incomingStageId !== undefined &&
    currentStatus &&
    currentStatus !== 'open'
  ) {
    return NextResponse.json(
      {
        error: 'CLOSED_DEAL_STAGE_MOVE',
        message:
          'Cannot move a closed deal to a different stage. Reopen it first.',
      },
      { status: 422 }
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const updatePayload: Record<string, any> = {
    last_activity_at: new Date().toISOString(),
  };

  // Regular editable fields — only include if present in body
  if (title !== undefined) updatePayload.title = title;
  if (value !== undefined) updatePayload.value = value;
  if (currency !== undefined) updatePayload.currency = currency;
  if (contact_id !== undefined) updatePayload.contact_id = contact_id;
  if (pipeline_id !== undefined) updatePayload.pipeline_id = pipeline_id;
  if (notes !== undefined) updatePayload.notes = notes;
  if (expected_close_date !== undefined)
    updatePayload.expected_close_date = expected_close_date;
  if (assigned_to !== undefined) {
    if (assigned_to !== deal.assigned_to && !canManageMembers(ctx.role)) {
      return NextResponse.json(
        {
          error: 'CANNOT_REASSIGN_DEAL',
          message: 'Only managers and admins can reassign deal ownership.',
        },
        { status: 403 }
      );
    }
    updatePayload.assigned_to = assigned_to;
  }
  if (incomingStageId !== undefined) updatePayload.stage_id = incomingStageId;
  if (property_id !== undefined) updatePayload.property_id = property_id;
  if (token_amount !== undefined) updatePayload.token_amount = token_amount;
  if (commission_pct !== undefined)
    updatePayload.commission_pct = commission_pct;
  if (commission_status !== undefined)
    updatePayload.commission_status = commission_status;
  if (channel_partner_name !== undefined)
    updatePayload.channel_partner_name = channel_partner_name;
  if (commission_amount !== undefined) {
    updatePayload.commission_amount = commission_amount;
  } else if (
    commission_pct !== undefined ||
    value !== undefined ||
    won_value !== undefined
  ) {
    const effValue = Number(
      won_value ?? value ?? deal.won_value ?? deal.value ?? 0
    );
    const effPct = Number(commission_pct ?? deal.commission_pct ?? 0);
    if (effValue > 0 && effPct > 0) {
      updatePayload.commission_amount = Math.round((effValue * effPct) / 100);
    }
  }

  // Status transition logic
  if (incomingStatus !== undefined) {
    updatePayload.status = incomingStatus;

    if (
      (incomingStatus === 'won' || incomingStatus === 'lost') &&
      currentStatus !== incomingStatus
    ) {
      // Freeze closed_at only on the first close (don't overwrite on re-close)
      updatePayload.closed_at = deal.closed_at ?? new Date().toISOString();

      if (incomingStatus === 'lost') {
        // Snapshot the current stage at time of loss (immutable after this)
        updatePayload.lost_from_stage_id = deal.stage_id;
        // Accept reason + note from client
        if (lost_reason_id !== undefined)
          updatePayload.lost_reason_id = lost_reason_id;
        if (lost_note !== undefined) updatePayload.lost_note = lost_note;
        if (re_engage_on !== undefined)
          updatePayload.re_engage_on = re_engage_on;
      }

      if (incomingStatus === 'won') {
        if (won_value !== undefined) updatePayload.won_value = won_value;
      }
    }

    if (incomingStatus === 'open' && currentStatus !== 'open') {
      // Reopen: clear close-specific fields, increment counter
      updatePayload.closed_at = null;
      updatePayload.lost_reason_id = null;
      updatePayload.lost_note = null;
      updatePayload.lost_from_stage_id = null;
      updatePayload.re_engage_on = null;
      // won_value kept intentionally for historical reference
      updatePayload.reopened_count = (deal.reopened_count ?? 0) + 1;
    }
  }

  const { error } = await supabaseAdmin()
    .from('deals')
    .update(updatePayload)
    .eq('id', id)
    .eq('account_id', ctx.accountId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Closed-loop actions on Deal Won transition
  if (incomingStatus === 'won' && currentStatus !== 'won') {
    const admin = supabaseAdmin();
    const targetPropertyId =
      property_id !== undefined ? property_id : (deal.property_id ?? null);

    // 1. Decrement linked property inventory & mark Sold Out at 0
    if (targetPropertyId) {
      try {
        const propTable = admin.from('properties') as unknown as {
          select?: (cols: string) => {
            eq: (
              c: string,
              v: string
            ) => {
              eq: (
                c2: string,
                v2: string
              ) => {
                maybeSingle: () => Promise<{
                  data: {
                    id: string;
                    units_available?: number | null;
                  } | null;
                }>;
              };
            };
          };
          update?: (patch: Record<string, unknown>) => {
            eq: (c: string, v: string) => Promise<{ error?: unknown }>;
          };
        };
        if (
          propTable &&
          typeof propTable.select === 'function' &&
          typeof propTable.update === 'function'
        ) {
          const { data: prop } = await propTable
            .select('id, units_available, listing_status')
            .eq('id', targetPropertyId)
            .eq('account_id', ctx.accountId)
            .maybeSingle();
          if (
            prop &&
            typeof prop.units_available === 'number' &&
            prop.units_available > 0
          ) {
            const nextUnits = prop.units_available - 1;
            const propPatch: Record<string, unknown> = {
              units_available: nextUnits,
              updated_at: new Date().toISOString(),
            };
            if (nextUnits === 0) {
              propPatch.listing_status = 'sold';
            }
            await propTable.update(propPatch).eq('id', prop.id);
          }
        }
      } catch (propErr) {
        console.warn('[PATCH /api/deals] property unit sync warning:', propErr);
      }
    }

    // 2. Convert active Channel Partner registrations on this buyer
    if (deal.contact_id) {
      try {
        const cpTable = admin.from('cp_registrations') as unknown as {
          update?: (patch: Record<string, unknown>) => {
            eq: (
              c: string,
              v: string
            ) => {
              eq: (
                c2: string,
                v2: string
              ) => {
                eq: (c3: string, v3: string) => Promise<{ error?: unknown }>;
              };
            };
          };
        };
        if (cpTable && typeof cpTable.update === 'function') {
          await cpTable
            .update({ status: 'converted' })
            .eq('account_id', ctx.accountId)
            .eq('contact_id', deal.contact_id)
            .eq('status', 'active');
        }
      } catch (cpErr) {
        console.warn('[PATCH /api/deals] cp conversion warning:', cpErr);
      }
    }

    // 3. Create brokerage invoice follow-up task when commission > 0 and pending
    try {
      const effValue = Number(
        won_value ?? value ?? deal.won_value ?? deal.value ?? 0
      );
      const effPct = Number(commission_pct ?? deal.commission_pct ?? 0);
      const effCommAmount = Number(
        updatePayload.commission_amount ??
          deal.commission_amount ??
          (effValue > 0 && effPct > 0
            ? Math.round((effValue * effPct) / 100)
            : 0)
      );
      const effCommStatus =
        commission_status ?? deal.commission_status ?? 'pending';

      if (effCommStatus === 'pending' && effCommAmount > 0) {
        const tasksTable = admin.from('tasks') as unknown as {
          insert?: (
            row: Record<string, unknown>
          ) => Promise<{ error?: unknown }>;
        };
        if (tasksTable && typeof tasksTable.insert === 'function') {
          const assigneeUid =
            dealAssigneeUserId ?? conv?.assigned_agent_id ?? ctx.userId;
          await tasksTable.insert({
            account_id: ctx.accountId,
            contact_id: deal.contact_id ?? null,
            title: `Raise Brokerage Invoice: ${title ?? deal.title}`,
            due_at: new Date().toISOString(),
            assigned_to: assigneeUid,
            created_by: ctx.userId,
            done: false,
          });
        }
      }
    } catch (taskErr) {
      console.warn('[PATCH /api/deals] brokerage task warning:', taskErr);
    }
  }

  if (
    (incomingStatus === 'won' || incomingStatus === 'lost') &&
    currentStatus !== incomingStatus
  ) {
    const eventName = incomingStatus === 'won' ? 'deal.won' : 'deal.lost';
    void dispatchWebhookEvent(supabaseAdmin(), ctx.accountId, eventName, {
      deal_id: id,
      title: title ?? deal.title,
      contact_id: deal.contact_id,
      property_id:
        property_id !== undefined ? property_id : (deal.property_id ?? null),
      value: won_value ?? value ?? deal.won_value ?? deal.value ?? null,
      lost_reason_id:
        incomingStatus === 'lost' ? (lost_reason_id ?? null) : null,
      closed_at: updatePayload.closed_at ?? new Date().toISOString(),
    }).catch(() => {});
  }

  return NextResponse.json({ ok: true });
}
