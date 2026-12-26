import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';

/**
 * GET /api/super-admin/compliance/deletions
 *
 * Lists Meta Platform automated data deletion callback requests tracked in
 * `data_deletion_requests` so operators can verify compliance callbacks.
 */
export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const rawLimit = Number(new URL(request.url).searchParams.get('limit'));
    const limit =
      Number.isFinite(rawLimit) && rawLimit >= 1
        ? Math.min(200, Math.floor(rawLimit))
        : 100;

    const { data, error } = await admin
      .from('data_deletion_requests')
      .select(
        'id, confirmation_code, platform, platform_user_id, status, affected_accounts, requested_at, completed_at'
      )
      .order('requested_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('[super-admin/compliance/deletions GET] error:', error);
      return NextResponse.json(
        { error: 'Failed to load data deletion requests' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      requests: data ?? [],
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
