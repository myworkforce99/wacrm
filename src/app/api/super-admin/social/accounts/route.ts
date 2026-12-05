import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { scrubSecrets } from '@/lib/super-admin/scrub';

const DEFAULT_EXPIRING_DAYS = 7;
const MAX_EXPIRING_DAYS = 90;

interface SocialAccountRow {
  id: string;
  account_id: string;
  platform: string;
  display_name: string;
  platform_user_id: string;
  token_expires_at: string | null;
  avatar_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * GET /api/super-admin/social/accounts?expiringWithinDays=7
 *
 * Social Token Watchdog: surfaces `social_accounts` whose connection is
 * inactive (`is_active = false`) or whose OAuth token has expired / expires
 * within `expiringWithinDays` days so operators can warn tenants before
 * scheduled posts fail. Never selects or exposes `access_token_enc`.
 */
export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const url = new URL(request.url);
    const rawDays = Number(url.searchParams.get('expiringWithinDays'));
    const expiringWithinDays =
      Number.isFinite(rawDays) && rawDays >= 1
        ? Math.min(MAX_EXPIRING_DAYS, Math.floor(rawDays))
        : DEFAULT_EXPIRING_DAYS;

    const nowMs = Date.now();
    const cutoffIso = new Date(
      nowMs + expiringWithinDays * 86_400_000
    ).toISOString();

    const [socialRes, accountsRes] = await Promise.all([
      admin
        .from('social_accounts')
        .select(
          'id, account_id, platform, display_name, platform_user_id, token_expires_at, avatar_url, is_active, created_at, updated_at'
        )
        .or(`is_active.eq.false,token_expires_at.lte.${cutoffIso}`)
        .order('token_expires_at', { ascending: true, nullsFirst: false })
        .limit(200),
      admin.from('accounts').select('id, name'),
    ]);

    if (socialRes.error) {
      console.error(
        '[super-admin/social/accounts GET] query error:',
        socialRes.error
      );
      return NextResponse.json(
        { error: 'Failed to load social accounts' },
        { status: 500 }
      );
    }

    const accountName = new Map<string, string>();
    for (const a of accountsRes.data ?? []) {
      accountName.set(a.id, a.name);
    }

    const flagged = ((socialRes.data ?? []) as SocialAccountRow[]).map(
      (row) => {
        const expMs = row.token_expires_at
          ? Date.parse(row.token_expires_at)
          : null;
        const hoursUntilExpiry =
          expMs !== null && Number.isFinite(expMs)
            ? Math.round((expMs - nowMs) / 3_600_000)
            : null;

        const healthStatus: 'disconnected' | 'expired' | 'expiring_soon' =
          !row.is_active
            ? 'disconnected'
            : hoursUntilExpiry !== null && hoursUntilExpiry <= 0
              ? 'expired'
              : 'expiring_soon';

        return {
          id: row.id,
          account_id: row.account_id,
          account_name: accountName.get(row.account_id) ?? row.account_id,
          platform: row.platform,
          display_name: row.display_name,
          platform_user_id: row.platform_user_id,
          token_expires_at: row.token_expires_at,
          hours_until_expiry: hoursUntilExpiry,
          is_active: row.is_active,
          health_status: healthStatus,
          updated_at: row.updated_at,
        };
      }
    );

    return NextResponse.json(
      scrubSecrets({
        expiring_within_days: expiringWithinDays,
        total_flagged: flagged.length,
        accounts: flagged,
      })
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
