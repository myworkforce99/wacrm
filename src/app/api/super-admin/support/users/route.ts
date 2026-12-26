import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { scrubSecrets } from '@/lib/super-admin/scrub';

/**
 * GET /api/super-admin/support/users?q=
 *
 * Customer support lookup across `auth.users`, `profiles`, and pending
 * `account_invitations` to spot unlinked users (triggering
 * `AccountAccessAlert`), unavailable agents, or stuck/expired invites.
 */
export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const q = (new URL(request.url).searchParams.get('q') ?? '')
      .trim()
      .toLowerCase();

    const authUsers: Array<{
      id: string;
      email: string | null;
      full_name: string | null;
      email_confirmed_at: string | null;
      last_sign_in_at: string | null;
      created_at: string;
    }> = [];

    for (let page = 1; page <= 5; page++) {
      const { data: listData, error: listErr } =
        await admin.auth.admin.listUsers({
          page,
          perPage: 200,
        });
      if (listErr) {
        console.error('[super-admin/support/users GET] listUsers:', listErr);
        return NextResponse.json(
          { error: 'Failed to list auth users' },
          { status: 500 }
        );
      }
      const batch = listData?.users ?? [];
      for (const u of batch) {
        const metaName =
          typeof u.user_metadata?.full_name === 'string'
            ? u.user_metadata.full_name
            : null;
        authUsers.push({
          id: u.id,
          email: u.email ?? null,
          full_name: metaName,
          email_confirmed_at: u.email_confirmed_at ?? null,
          last_sign_in_at: u.last_sign_in_at ?? null,
          created_at: u.created_at,
        });
      }
      if (batch.length < 200) break;
    }

    const [profilesRes, accountsRes, invitesRes] = await Promise.all([
      admin
        .from('profiles')
        .select(
          'id, user_id, account_id, account_role, full_name, email, is_available, created_at'
        ),
      admin.from('accounts').select('id, name'),
      admin
        .from('account_invitations')
        .select(
          'id, account_id, role, label, created_at, expires_at, accepted_at'
        )
        .is('accepted_at', null)
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    if (profilesRes.error || accountsRes.error || invitesRes.error) {
      console.error(
        '[super-admin/support/users GET] lookup error:',
        profilesRes.error ?? accountsRes.error ?? invitesRes.error
      );
      return NextResponse.json(
        { error: 'Failed to load user directory' },
        { status: 500 }
      );
    }

    const accountName = new Map<string, string>();
    for (const a of accountsRes.data ?? []) {
      accountName.set(a.id, a.name);
    }

    const profileByUserId = new Map<
      string,
      {
        id: string;
        user_id: string;
        account_id: string | null;
        account_role: string | null;
        full_name: string | null;
        email: string | null;
        is_available: boolean;
        created_at: string;
      }
    >();
    for (const p of profilesRes.data ?? []) {
      profileByUserId.set(p.user_id, p);
    }

    const combinedUsers = authUsers.map((u) => {
      const prof = profileByUserId.get(u.id) ?? null;
      const isUnlinked = !prof || !prof.account_id || !prof.account_role;
      return {
        user_id: u.id,
        email: u.email ?? prof?.email ?? null,
        full_name: prof?.full_name ?? u.full_name ?? null,
        email_confirmed: Boolean(u.email_confirmed_at),
        last_sign_in_at: u.last_sign_in_at,
        created_at: u.created_at,
        is_unlinked: isUnlinked,
        account_id: prof?.account_id ?? null,
        account_name: prof?.account_id
          ? (accountName.get(prof.account_id) ?? prof.account_id)
          : null,
        account_role: prof?.account_role ?? null,
        is_available: prof?.is_available ?? null,
      };
    });

    const filteredUsers = q
      ? combinedUsers.filter(
          (u) =>
            u.user_id.toLowerCase().includes(q) ||
            (u.email?.toLowerCase().includes(q) ?? false) ||
            (u.full_name?.toLowerCase().includes(q) ?? false) ||
            (u.account_name?.toLowerCase().includes(q) ?? false)
        )
      : [
          ...combinedUsers.filter((u) => u.is_unlinked),
          ...combinedUsers.filter((u) => !u.is_unlinked),
        ];

    const nowMs = Date.now();
    const pendingInvites = (invitesRes.data ?? [])
      .map((inv) => ({
        id: inv.id,
        account_id: inv.account_id,
        account_name: accountName.get(inv.account_id) ?? inv.account_id,
        role: inv.role,
        label: inv.label,
        created_at: inv.created_at,
        expires_at: inv.expires_at,
        is_expired: Date.parse(inv.expires_at) < nowMs,
      }))
      .filter((inv) => {
        if (!q) return true;
        return (
          inv.id.toLowerCase().includes(q) ||
          inv.account_id.toLowerCase().includes(q) ||
          inv.account_name.toLowerCase().includes(q) ||
          (inv.label?.toLowerCase().includes(q) ?? false)
        );
      });

    return NextResponse.json(
      scrubSecrets({
        unlinked_count: combinedUsers.filter((u) => u.is_unlinked).length,
        users: filteredUsers.slice(0, 60),
        pending_invitations: pendingInvites.slice(0, 50),
      })
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
