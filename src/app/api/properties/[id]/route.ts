// ============================================================
// DELETE /api/properties/[id]
//
// Admin+ only property deletion endpoint. Mirrors Migration 130
// RLS (`is_account_member(account_id, 'admin')`) and records a
// `property.deleted` compliance audit event.
// ============================================================

import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { recordAuditLog } from '@/lib/audit/log';

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireRole('admin');
    const { id } = await params;

    if (!id) {
      return NextResponse.json(
        { error: 'Property id is required' },
        { status: 400 }
      );
    }

    const { data: deleted, error } = await ctx.supabase
      .from('properties')
      .delete()
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .select('id, title')
      .maybeSingle();

    if (error) {
      console.error('[DELETE /api/properties/[id]] error:', error);
      return NextResponse.json(
        { error: 'Failed to delete property' },
        { status: 500 }
      );
    }

    if (!deleted) {
      return NextResponse.json(
        { error: 'Property not found' },
        { status: 404 }
      );
    }

    await recordAuditLog({
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'property.deleted',
      entityType: 'property',
      entityId: deleted.id,
      metadata: { title: deleted.title },
      request,
    });

    return NextResponse.json({ success: true, id: deleted.id });
  } catch (err) {
    return toErrorResponse(err);
  }
}
