// ============================================================
// GET /api/account/audit-logs
//
// Admin+ read-only endpoint returning recent security & compliance
// audit log entries for the caller's workspace.
// ============================================================

import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const url = new URL(request.url);
    const limitParam = Number(url.searchParams.get('limit') || '50');
    const limit = Number.isFinite(limitParam)
      ? Math.min(Math.max(Math.floor(limitParam), 1), 100)
      : 50;
    const actionFilter = url.searchParams.get('action')?.trim() || '';

    let query = ctx.supabase
      .from('audit_logs')
      .select(
        'id, actor_user_id, actor_email, action, entity_type, entity_id, metadata, ip_address, created_at'
      )
      .eq('account_id', ctx.accountId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (actionFilter) {
      query = query.eq('action', actionFilter);
    }

    const { data, error } = await query;

    if (error) {
      console.error('[GET /api/account/audit-logs] fetch error:', error);
      return NextResponse.json(
        { error: 'Failed to load audit logs' },
        { status: 500 }
      );
    }

    return NextResponse.json({ logs: data ?? [] });
  } catch (err) {
    return toErrorResponse(err);
  }
}
