import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { scrubSecrets } from '@/lib/super-admin/scrub';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/**
 * GET /api/super-admin/audit-logs?action=&accountId=&limit=50
 *
 * Returns recent immutable operator audit events from `super_admin_audit_logs`,
 * hydrated with target workspace names and scrubbed of any sensitive fields.
 */
export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const url = new URL(request.url);
    const action = url.searchParams.get('action')?.trim() || '';
    const accountId = url.searchParams.get('accountId')?.trim() || '';
    const rawLimit = Number(url.searchParams.get('limit'));
    const limit =
      Number.isFinite(rawLimit) && rawLimit >= 1
        ? Math.min(MAX_LIMIT, Math.floor(rawLimit))
        : DEFAULT_LIMIT;

    let logsQuery = admin
      .from('super_admin_audit_logs')
      .select(
        'id, operator_user_id, operator_email, action, target_account_id, target_entity, target_id, metadata, ip_address, created_at'
      );

    if (action) {
      logsQuery = logsQuery.eq('action', action);
    }
    if (accountId) {
      logsQuery = logsQuery.eq('target_account_id', accountId);
    }

    const orderedQuery = logsQuery
      .order('created_at', { ascending: false })
      .limit(limit);

    const [logsRes, accountsRes] = await Promise.all([
      orderedQuery,
      admin.from('accounts').select('id, name'),
    ]);

    if (logsRes.error) {
      console.error('[super-admin/audit-logs GET] error:', logsRes.error);
      return NextResponse.json(
        { error: 'Failed to load super admin audit logs' },
        { status: 500 }
      );
    }

    const accountName = new Map<string, string>();
    for (const a of accountsRes.data ?? []) {
      accountName.set(a.id, a.name);
    }

    const logs = (logsRes.data ?? []).map((row) => ({
      ...row,
      target_account_name: row.target_account_id
        ? (accountName.get(row.target_account_id) ?? row.target_account_id)
        : null,
    }));

    return NextResponse.json(scrubSecrets({ logs }));
  } catch (err) {
    return toErrorResponse(err);
  }
}
