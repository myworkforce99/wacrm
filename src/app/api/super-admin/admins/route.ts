import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toErrorResponse } from '@/lib/auth/account';
import {
  parseSuperAdminEmails,
  requireSuperAdmin,
} from '@/lib/auth/super-admin';
import { recordSuperAdminAudit } from '@/lib/super-admin/audit';

const AddAdminSchema = z.object({
  email: z.string().trim().email().max(320),
  note: z.string().trim().max(200).optional().nullable(),
});

const RemoveAdminSchema = z.object({
  user_id: z.string().uuid(),
});

/**
 * GET /api/super-admin/admins
 *
 * Lists database-managed `platform_admins` rows alongside read-only
 * `.env` `SUPER_ADMIN_EMAILS` bootstrap operators.
 */
export async function GET() {
  try {
    const { admin } = await requireSuperAdmin();

    const { data, error } = await admin
      .from('platform_admins')
      .select('user_id, email, note, created_at')
      .order('created_at', { ascending: true });

    if (error) {
      console.error('[super-admin/admins GET] error:', error);
      return NextResponse.json(
        { error: 'Failed to load platform admins' },
        { status: 500 }
      );
    }

    const envEmails = Array.from(parseSuperAdminEmails());
    const envSet = new Set(envEmails);

    const dbEmailSet = new Set(
      (data ?? [])
        .map((row) => (row.email ? String(row.email).toLowerCase() : null))
        .filter((em): em is string => Boolean(em))
    );

    const dbAdmins = (data ?? []).map((row) => ({
      user_id: row.user_id,
      email: row.email ?? null,
      note: row.note ?? null,
      created_at: row.created_at,
      source: 'db' as const,
      removable: true,
      also_in_env: Boolean(
        row.email && envSet.has(String(row.email).toLowerCase())
      ),
    }));

    const envOnlyAdmins = envEmails
      .filter((em) => !dbEmailSet.has(em.toLowerCase()))
      .map((em) => ({
        user_id: null,
        email: em,
        note: 'SUPER_ADMIN_EMAILS (.env)',
        created_at: null,
        source: 'env' as const,
        removable: false,
        also_in_env: true,
      }));

    return NextResponse.json({
      admins: [...dbAdmins, ...envOnlyAdmins],
      db_count: dbAdmins.length,
      env_count: envOnlyAdmins.length,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * POST /api/super-admin/admins
 *
 * Promote an existing `auth.users` account (by verified email) into
 * `platform_admins`.
 */
export async function POST(request: Request) {
  try {
    const { admin, userId, email: operatorEmail } = await requireSuperAdmin();

    const rawBody = await request.json().catch(() => null);
    const parsed = AddAdminSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid email payload' },
        { status: 400 }
      );
    }

    const targetEmail = parsed.data.email.toLowerCase();
    const note = parsed.data.note?.trim() || null;

    // Look up auth.users by email (paginated up to 5 pages of 200).
    let matchedUser: {
      id: string;
      email?: string | null;
      email_confirmed_at?: string | null;
    } | null = null;
    for (let page = 1; page <= 5; page++) {
      const { data: usersData, error: listErr } =
        await admin.auth.admin.listUsers({
          page,
          perPage: 200,
        });
      if (listErr) {
        console.error('[super-admin/admins POST] listUsers error:', listErr);
        return NextResponse.json(
          { error: 'Failed to look up user in auth directory' },
          { status: 500 }
        );
      }
      const users = usersData?.users ?? [];
      const found = users.find((u) => u.email?.toLowerCase() === targetEmail);
      if (found) {
        matchedUser = found;
        break;
      }
      if (users.length < 200) break;
    }

    if (!matchedUser) {
      return NextResponse.json(
        { error: `No auth user found for email ${targetEmail}` },
        { status: 404 }
      );
    }

    if (!matchedUser.email_confirmed_at) {
      return NextResponse.json(
        {
          error: `User ${targetEmail} has not verified their email address yet`,
        },
        { status: 400 }
      );
    }

    const { data: inserted, error: upErr } = await admin
      .from('platform_admins')
      .upsert(
        {
          user_id: matchedUser.id,
          email: matchedUser.email ?? targetEmail,
          note,
        },
        { onConflict: 'user_id' }
      )
      .select('user_id, email, note, created_at')
      .single();

    if (upErr) {
      console.error('[super-admin/admins POST] upsert error:', upErr);
      return NextResponse.json(
        { error: 'Failed to grant platform admin access' },
        { status: 500 }
      );
    }

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail,
      action: 'platform_admin.added',
      targetEntity: 'platform_admin',
      targetId: matchedUser.id,
      metadata: { target_email: targetEmail, note },
      request,
    });

    return NextResponse.json({ admin: inserted }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * DELETE /api/super-admin/admins
 *
 * Revoke a database-managed `platform_admins` entry. Blocks removing
 * the last operator if doing so would leave zero admins (across DB + env).
 */
export async function DELETE(request: Request) {
  try {
    const { admin, userId, email: operatorEmail } = await requireSuperAdmin();

    const urlUserId = new URL(request.url).searchParams.get('userId')?.trim();
    const rawBody = await request.json().catch(() => ({}));
    const candidate = urlUserId
      ? { user_id: urlUserId }
      : (rawBody as Record<string, unknown>);

    const parsed = RemoveAdminSchema.safeParse(candidate);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid user_id' },
        { status: 400 }
      );
    }

    const targetUserId = parsed.data.user_id;

    const { data: allRows, error: countErr } = await admin
      .from('platform_admins')
      .select('user_id, email');

    if (countErr) {
      return NextResponse.json(
        { error: 'Failed to verify existing platform admins' },
        { status: 500 }
      );
    }

    const targetRow = (allRows ?? []).find((r) => r.user_id === targetUserId);
    if (!targetRow) {
      return NextResponse.json(
        { error: 'Platform admin entry not found' },
        { status: 404 }
      );
    }

    const remainingDbCount = (allRows ?? []).filter(
      (r) => r.user_id !== targetUserId
    ).length;
    const envCount = parseSuperAdminEmails().size;

    if (targetUserId === userId && remainingDbCount === 0 && envCount === 0) {
      return NextResponse.json(
        { error: 'Cannot remove yourself when no other platform admin exists' },
        { status: 400 }
      );
    }

    const { error: delErr } = await admin
      .from('platform_admins')
      .delete()
      .eq('user_id', targetUserId);

    if (delErr) {
      console.error('[super-admin/admins DELETE] error:', delErr);
      return NextResponse.json(
        { error: 'Failed to remove platform admin' },
        { status: 500 }
      );
    }

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail,
      action: 'platform_admin.removed',
      targetEntity: 'platform_admin',
      targetId: targetUserId,
      metadata: { target_email: targetRow.email ?? null },
      request,
    });

    return NextResponse.json({ success: true, removed_user_id: targetUserId });
  } catch (err) {
    return toErrorResponse(err);
  }
}
