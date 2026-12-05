import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';

interface AccountRow {
  id: string;
  name: string;
  owner_user_id: string | null;
  subscription_status: string;
  plan_tier: string;
  seat_limit: number;
  current_period_end: string | null;
  ai_monthly_token_limit: number | null;
  created_at: string;
}

/**
 * GET /api/super-admin/tenants?q=&status=&tier=
 *
 * Lists workspaces for Super Admin billing & support operations,
 * hydrated with member counts, owner info, WhatsApp status, and
 * current-month AI token usage.
 */
export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();

    const url = new URL(request.url);
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const statusFilter = (url.searchParams.get('status') ?? '').trim();
    const tierFilter = (url.searchParams.get('tier') ?? '').trim();

    let query = admin
      .from('accounts')
      .select(
        'id, name, owner_user_id, subscription_status, plan_tier, seat_limit, current_period_end, ai_monthly_token_limit, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(200);

    if (statusFilter && statusFilter !== 'all') {
      query = query.eq('subscription_status', statusFilter);
    }
    if (tierFilter && tierFilter !== 'all') {
      query = query.eq('plan_tier', tierFilter);
    }

    const { data: accounts, error } = await query;
    if (error) {
      console.error('[super-admin/tenants GET] error:', error);
      return NextResponse.json(
        { error: 'Failed to load workspaces' },
        { status: 500 }
      );
    }

    const accountRows = (accounts ?? []) as AccountRow[];
    const accountIds = accountRows.map((a) => a.id);

    if (accountIds.length === 0) {
      return NextResponse.json({ tenants: [] });
    }

    const now = new Date();
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
    ).toISOString();

    const [profilesRes, waRes, aiUsageRes] = await Promise.all([
      admin
        .from('profiles')
        .select('account_id, user_id, full_name, email, account_role')
        .in('account_id', accountIds),
      admin
        .from('whatsapp_config')
        .select(
          'account_id, phone_number_id, waba_id, status, onboarding_method, registered_at, last_registration_error, mirror_inbound_media'
        )
        .in('account_id', accountIds),
      admin
        .from('ai_usage_log')
        .select('account_id, total_tokens')
        .in('account_id', accountIds)
        .gte('created_at', monthStart),
    ]);

    const memberCountByAccount = new Map<string, number>();
    const ownerByAccount = new Map<
      string,
      { full_name: string | null; email: string | null }
    >();

    for (const p of profilesRes.data ?? []) {
      if (!p.account_id) continue;
      memberCountByAccount.set(
        p.account_id,
        (memberCountByAccount.get(p.account_id) ?? 0) + 1
      );
      if (p.account_role === 'owner' || !ownerByAccount.has(p.account_id)) {
        ownerByAccount.set(p.account_id, {
          full_name: p.full_name ?? null,
          email: p.email ?? null,
        });
      }
    }

    const waByAccount = new Map<
      string,
      {
        phone_number_id: string | null;
        waba_id: string | null;
        status: string | null;
        onboarding_method: string | null;
        registered_at: string | null;
        last_registration_error: string | null;
        mirror_inbound_media: boolean | null;
      }
    >();
    for (const w of waRes.data ?? []) {
      waByAccount.set(w.account_id, w);
    }

    const tokensByAccount = new Map<string, number>();
    for (const u of aiUsageRes.data ?? []) {
      tokensByAccount.set(
        u.account_id,
        (tokensByAccount.get(u.account_id) ?? 0) + (u.total_tokens ?? 0)
      );
    }

    const tenants = accountRows
      .map((a) => {
        const owner = ownerByAccount.get(a.id) ?? null;
        const wa = waByAccount.get(a.id) ?? null;
        return {
          ...a,
          owner_name: owner?.full_name ?? null,
          owner_email: owner?.email ?? null,
          member_count: memberCountByAccount.get(a.id) ?? 0,
          ai_tokens_this_month: tokensByAccount.get(a.id) ?? 0,
          whatsapp: wa
            ? {
                configured: true,
                phone_number_id: wa.phone_number_id,
                waba_id: wa.waba_id,
                status: wa.status,
                onboarding_method: wa.onboarding_method,
                registered_at: wa.registered_at,
                last_registration_error: wa.last_registration_error,
                mirror_inbound_media: wa.mirror_inbound_media !== false,
              }
            : { configured: false },
        };
      })
      .filter((item) => {
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          (item.owner_email ?? '').toLowerCase().includes(q) ||
          (item.owner_name ?? '').toLowerCase().includes(q)
        );
      });

    return NextResponse.json({ tenants });
  } catch (err) {
    return toErrorResponse(err);
  }
}
