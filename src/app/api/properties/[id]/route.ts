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
import { supabaseAdmin } from '@/lib/automations/admin-client';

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
      .select('id, title, images, documents')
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

    const extractPaths = (items: unknown): string[] => {
      if (!Array.isArray(items)) return [];
      return items
        .map((item) =>
          item &&
          typeof item === 'object' &&
          typeof (item as { path?: unknown }).path === 'string'
            ? ((item as { path: string }).path as string)
            : null
        )
        .filter((p): p is string => Boolean(p));
    };

    const mediaPaths = Array.from(
      new Set([
        ...extractPaths((deleted as { images?: unknown }).images),
        ...extractPaths((deleted as { documents?: unknown }).documents),
      ])
    );

    if (mediaPaths.length > 0) {
      try {
        const storageClient =
          ctx.supabase.storage &&
          typeof ctx.supabase.storage.from === 'function'
            ? ctx.supabase
            : supabaseAdmin();
        const { error: storageErr } = await storageClient.storage
          .from('property-media')
          .remove(mediaPaths);
        if (storageErr) {
          console.warn(
            '[DELETE /api/properties/[id]] property-media cleanup warning:',
            storageErr.message
          );
        }
      } catch (storageErr) {
        console.warn(
          '[DELETE /api/properties/[id]] property-media cleanup error:',
          storageErr
        );
      }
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
