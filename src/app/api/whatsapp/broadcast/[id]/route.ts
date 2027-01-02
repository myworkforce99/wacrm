// ============================================================
// DELETE /api/whatsapp/broadcast/[id]
//
// Admin+ only broadcast deletion endpoint. Mirrors canCreateBroadcast
// (`admin`/`owner`) and migration 148's admin-gated RLS policies on
// `broadcasts`. Refuses to delete an actively sending campaign so
// in-flight Meta messages don't lose their parent campaign row.
// ============================================================

import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, accountId } = await requireRole('admin');
    const { id } = await params;

    if (!id) {
      return NextResponse.json(
        { error: 'Broadcast id is required' },
        { status: 400 }
      );
    }

    const { data: existing, error: fetchError } = await supabase
      .from('broadcasts')
      .select('id, status')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (fetchError) {
      console.error('[DELETE /api/whatsapp/broadcast/[id]] fetch:', fetchError);
      return NextResponse.json(
        { error: 'Failed to load broadcast' },
        { status: 500 }
      );
    }

    if (!existing) {
      return NextResponse.json(
        { error: 'Broadcast not found' },
        { status: 404 }
      );
    }

    if (existing.status === 'sending') {
      return NextResponse.json(
        { error: 'Cannot delete a broadcast while it is sending' },
        { status: 409 }
      );
    }

    const { error: deleteError } = await supabase
      .from('broadcasts')
      .delete()
      .eq('id', id)
      .eq('account_id', accountId);

    if (deleteError) {
      console.error(
        '[DELETE /api/whatsapp/broadcast/[id]] delete:',
        deleteError
      );
      return NextResponse.json(
        { error: 'Failed to delete broadcast' },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * Cancel a scheduled broadcast (moves back to draft & clears `scheduled_at`).
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, accountId } = await requireRole('admin');
    const { id } = await params;

    if (!id) {
      return NextResponse.json(
        { error: 'Broadcast id is required' },
        { status: 400 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
    };
    if (body.action !== 'cancel_schedule') {
      return NextResponse.json(
        { error: 'Unsupported action' },
        { status: 400 }
      );
    }

    const { data: existing, error: fetchError } = await supabase
      .from('broadcasts')
      .select('id, status')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (fetchError) {
      return NextResponse.json(
        { error: 'Failed to load broadcast' },
        { status: 500 }
      );
    }
    if (!existing) {
      return NextResponse.json(
        { error: 'Broadcast not found' },
        { status: 404 }
      );
    }
    if (existing.status !== 'scheduled') {
      return NextResponse.json(
        { error: 'Only scheduled broadcasts can be unscheduled' },
        { status: 409 }
      );
    }

    const { error: updErr } = await supabase
      .from('broadcasts')
      .update({
        status: 'draft',
        scheduled_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('account_id', accountId)
      .eq('status', 'scheduled');

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, id, status: 'draft' });
  } catch (err) {
    return toErrorResponse(err);
  }
}
