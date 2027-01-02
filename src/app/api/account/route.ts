// ============================================================
// /api/account
//
//   GET    — current caller's account + role. Any member.
//   PATCH  — update account name, template, or workspace settings. Admin+.
//   DELETE — permanently delete the workspace (Stripe sub cancel,
//            Meta/social token scrub, member relocation, cascade purge).
//            Owner only.
// ============================================================

import { NextResponse } from 'next/server';

import {
  requireRole,
  getCurrentAccount,
  toErrorResponse,
} from '@/lib/auth/account';
import { canDeleteAccount } from '@/lib/auth/roles';
import { recordAuditLog } from '@/lib/audit/log';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { getStripeClient } from '@/lib/billing/stripe';
import { SUB_CHECK_COOKIE_NAME } from '@/lib/billing/sub-cookie';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';

export async function GET() {
  try {
    const ctx = await getCurrentAccount();
    return NextResponse.json({
      account: ctx.account,
      role: ctx.role,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

const MAX_NAME_LEN = 80;

const TENANT_STORAGE_BUCKETS = [
  'chat-media',
  'social-media',
  'flow-media',
  'property-media',
] as const;

async function collectBucketPaths(
  admin: ReturnType<typeof supabaseAdmin>,
  bucket: string,
  prefix: string
): Promise<string[]> {
  const collected: string[] = [];
  let offset = 0;
  const pageSize = 100;

  while (true) {
    const { data, error } = await admin.storage
      .from(bucket)
      .list(prefix, { limit: pageSize, offset });
    if (error || !data || data.length === 0) break;

    for (const item of data) {
      if (!item.name) continue;
      const fullPath = `${prefix}/${item.name}`;
      // Supabase Storage marks folder entries with id === null
      if (item.id === null) {
        const nested = await collectBucketPaths(admin, bucket, fullPath);
        collected.push(...nested);
      } else {
        collected.push(fullPath);
      }
    }

    if (data.length < pageSize) break;
    offset += pageSize;
  }

  return collected;
}

async function purgeAccountStorage(
  admin: ReturnType<typeof supabaseAdmin>,
  accountId: string,
  ownerUserId: string
): Promise<void> {
  if (typeof admin?.storage?.from !== 'function') return;

  const accountPrefix = `account-${accountId}`;
  const targets: Array<{ bucket: string; prefix: string }> = [
    ...TENANT_STORAGE_BUCKETS.map((bucket) => ({
      bucket,
      prefix: accountPrefix,
    })),
    { bucket: 'avatars', prefix: ownerUserId },
    { bucket: 'avatars', prefix: accountPrefix },
  ];

  await Promise.allSettled(
    targets.map(async ({ bucket, prefix }) => {
      try {
        const paths = await collectBucketPaths(admin, bucket, prefix);
        for (let i = 0; i < paths.length; i += 100) {
          await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
        }
      } catch (storageErr) {
        console.warn(
          `[DELETE /api/account] storage cleanup warning (${bucket}/${prefix}):`,
          storageErr
        );
      }
    })
  );
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole('admin');

    // Per-user limit on admin-class mutations. Bounds accidental
    // abuse (script run in a loop) and a compromised admin session
    // spamming renames. Each admin endpoint keys its own bucket so
    // one route doesn't starve another.
    const limit = checkRateLimit(
      `admin:rename:${ctx.userId}`,
      RATE_LIMITS.adminAction
    );
    if (!limit.success) return rateLimitResponse(limit);

    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
      cost_sheet_template_id?: unknown;
      default_currency?: unknown;
      settings?: unknown;
    } | null;

    const updates: Record<string, unknown> = {};

    if (body?.name !== undefined) {
      if (typeof body.name !== 'string') {
        return NextResponse.json(
          { error: "'name' must be a string" },
          { status: 400 }
        );
      }
      const name = body.name.trim();
      if (name.length === 0) {
        return NextResponse.json(
          { error: 'Account name cannot be empty' },
          { status: 400 }
        );
      }
      if (name.length > MAX_NAME_LEN) {
        return NextResponse.json(
          { error: `Account name must be ${MAX_NAME_LEN} characters or fewer` },
          { status: 400 }
        );
      }
      updates.name = name;
    }

    if (body?.cost_sheet_template_id !== undefined) {
      if (
        typeof body.cost_sheet_template_id !== 'string' &&
        body.cost_sheet_template_id !== null
      ) {
        return NextResponse.json(
          { error: "'cost_sheet_template_id' must be a string or null" },
          { status: 400 }
        );
      }
      updates.cost_sheet_template_id = body.cost_sheet_template_id;
    }

    if (body?.default_currency !== undefined) {
      if (
        typeof body.default_currency !== 'string' ||
        !/^[A-Z]{3}$/.test(body.default_currency.trim())
      ) {
        return NextResponse.json(
          { error: "'default_currency' must be a 3-letter ISO-4217 code" },
          { status: 400 }
        );
      }
      updates.default_currency = body.default_currency.trim();
    }

    if (body?.settings !== undefined) {
      if (
        typeof body.settings !== 'object' ||
        body.settings === null ||
        Array.isArray(body.settings)
      ) {
        return NextResponse.json(
          { error: "'settings' must be a JSON object" },
          { status: 400 }
        );
      }

      const { data: currentAcc } = await ctx.supabase
        .from('accounts')
        .select('settings')
        .eq('id', ctx.accountId)
        .single();

      const currentSettings =
        (currentAcc?.settings as Record<string, unknown>) || {};
      updates.settings = { ...currentSettings, ...body.settings };
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: 'No valid fields provided for update' },
        { status: 400 }
      );
    }

    // RLS allows this UPDATE because accounts_update requires
    // `is_account_member(id, 'admin')`, and requireRole already
    // guaranteed the caller is admin+.
    const { data, error } = await ctx.supabase
      .from('accounts')
      .update(updates)
      .eq('id', ctx.accountId)
      .select('id, name, default_currency, cost_sheet_template_id, settings')
      .single();

    if (error) {
      console.error('[PATCH /api/account] update error:', error);
      return NextResponse.json(
        { error: 'Failed to update account' },
        { status: 500 }
      );
    }

    await recordAuditLog({
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'workspace.updated',
      entityType: 'account',
      entityId: ctx.accountId,
      metadata: { updated_fields: Object.keys(updates) },
      request,
    });

    return NextResponse.json({ account: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await requireRole('owner');
    if (!canDeleteAccount(ctx.role)) {
      return NextResponse.json(
        { error: 'Only the workspace owner can delete this account' },
        { status: 403 }
      );
    }

    const limit = checkRateLimit(
      `admin:deleteAccount:${ctx.userId}`,
      RATE_LIMITS.adminAction
    );
    if (!limit.success) return rateLimitResponse(limit);

    const body = (await request.json().catch(() => null)) as {
      confirmName?: unknown;
    } | null;
    const confirmName =
      typeof body?.confirmName === 'string' ? body.confirmName.trim() : '';

    if (!confirmName || confirmName !== ctx.account.name.trim()) {
      return NextResponse.json(
        { error: 'Confirmation name does not match workspace name' },
        { status: 400 }
      );
    }

    const admin = supabaseAdmin();

    // 1. Fetch billing identifiers before deleting anything.
    const { data: accountRow, error: fetchErr } = await admin
      .from('accounts')
      .select('id, stripe_subscription_id')
      .eq('id', ctx.accountId)
      .maybeSingle();

    if (fetchErr) {
      console.error('[DELETE /api/account] account lookup error:', fetchErr);
      return NextResponse.json(
        { error: 'Failed to verify workspace billing state' },
        { status: 500 }
      );
    }

    // 2. Cancel active Stripe subscription if configured & linked.
    const subId = accountRow?.stripe_subscription_id as string | null;
    if (subId) {
      const { getPlatformStripeConfig } = await import('@/lib/platform/config');
      const stripeCfg = await getPlatformStripeConfig();
      if (stripeCfg.secretKey) {
        try {
          const stripe = getStripeClient(stripeCfg.secretKey);
          await stripe.subscriptions.cancel(subId);
        } catch (stripeErr) {
          const code =
            stripeErr && typeof stripeErr === 'object' && 'code' in stripeErr
              ? (stripeErr as { code?: string }).code
              : undefined;
          // If Stripe already canceled/removed the subscription, continue deletion.
          if (code !== 'resource_missing') {
            console.error(
              '[DELETE /api/account] Stripe cancellation error:',
              stripeErr
            );
            return NextResponse.json(
              { error: 'Failed to cancel active Stripe subscription' },
              { status: 502 }
            );
          }
        }
      }
    }

    // 3. Relocate any other workspace members into fresh personal accounts so
    //    their login identities are not orphaned when this workspace is purged.
    const { data: otherMembers } = await admin
      .from('profiles')
      .select('user_id')
      .eq('account_id', ctx.accountId)
      .neq('user_id', ctx.userId);

    for (const member of otherMembers ?? []) {
      const memberId = member.user_id as string | undefined;
      if (!memberId) continue;
      const { error: relocateErr } = await ctx.supabase.rpc(
        'remove_account_member',
        { p_user_id: memberId }
      );
      if (relocateErr) {
        console.warn(
          '[DELETE /api/account] member relocation warning:',
          relocateErr.message
        );
      }
    }

    // 4. Explicitly revoke/scrub encrypted Meta & social tokens.
    await Promise.all([
      admin.from('whatsapp_config').delete().eq('account_id', ctx.accountId),
      admin.from('social_accounts').delete().eq('account_id', ctx.accountId),
      admin.from('api_keys').delete().eq('account_id', ctx.accountId),
    ]);

    // 5. Delete the workspace row (cascades all tenant tables and owner profile).
    const { error: deleteAccErr } = await admin
      .from('accounts')
      .delete()
      .eq('id', ctx.accountId);

    if (deleteAccErr) {
      console.error('[DELETE /api/account] delete error:', deleteAccErr);
      return NextResponse.json(
        { error: 'Failed to delete workspace' },
        { status: 500 }
      );
    }

    // 6. Purge tenant media from Supabase Storage buckets (best-effort).
    await purgeAccountStorage(admin, ctx.accountId, ctx.userId);

    // 7. Best-effort deletion of the owner's Supabase Auth user record.
    try {
      await admin.auth.admin.deleteUser(ctx.userId);
    } catch (authDelErr) {
      console.warn(
        '[DELETE /api/account] auth user cleanup warning:',
        authDelErr
      );
    }

    const res = NextResponse.json({
      ok: true,
      deletedAccountId: ctx.accountId,
    });
    res.cookies.delete(SUB_CHECK_COOKIE_NAME);
    return res;
  } catch (err) {
    return toErrorResponse(err);
  }
}
