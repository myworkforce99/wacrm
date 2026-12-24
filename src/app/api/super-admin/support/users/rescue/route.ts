import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import {
  generateInviteToken,
  inviteExpiresAt,
  inviteUrl,
} from '@/lib/auth/invitations';
import { computeTrialPeriodEnd, loadPlanCatalog } from '@/lib/billing/catalog';
import { recordSuperAdminAudit } from '@/lib/super-admin/audit';
import { getRequestOrigin } from '@/lib/http/origin';

const RescueSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create_personal_workspace'),
    user_id: z.string().uuid(),
  }),
  z.object({
    action: z.literal('attach_to_workspace'),
    user_id: z.string().uuid(),
    account_id: z.string().uuid(),
    account_role: z.enum(['admin', 'agent', 'viewer']),
    force: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('toggle_availability'),
    user_id: z.string().uuid(),
    is_available: z.boolean(),
  }),
  z.object({
    action: z.literal('revoke_invite'),
    invitation_id: z.string().uuid(),
  }),
  z.object({
    action: z.literal('reissue_invite'),
    invitation_id: z.string().uuid(),
    expires_in_days: z.number().int().min(1).max(365).optional(),
  }),
]);

function resolveSiteBaseUrl(request: Request): string {
  return getRequestOrigin(request);
}

/**
 * POST /api/super-admin/support/users/rescue
 *
 * Customer support & onboarding rescue actions:
 *   - `create_personal_workspace`: spin up a clean workspace for an orphaned `auth.users` row
 *   - `attach_to_workspace`: link an orphaned user into an existing workspace as admin/agent/viewer
 *   - `toggle_availability`: flip `profiles.is_available` if an agent gets stuck unavailable
 *   - `revoke_invite`: delete an unaccepted invitation
 *   - `reissue_invite`: rotate `token_hash` & `expires_at` on a pending/expired invite
 */
export async function POST(request: Request) {
  try {
    const {
      admin,
      userId: operatorUserId,
      email: operatorEmail,
    } = await requireSuperAdmin();

    const rawBody = await request.json().catch(() => null);
    const parsed = RescueSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid rescue payload' },
        { status: 400 }
      );
    }

    const input = parsed.data;

    if (input.action === 'create_personal_workspace') {
      const { data: authRes, error: authErr } =
        await admin.auth.admin.getUserById(input.user_id);
      if (authErr || !authRes?.user) {
        return NextResponse.json(
          { error: 'Auth user not found' },
          { status: 404 }
        );
      }

      const [{ data: existingProf }, { data: ownedAccount }] =
        await Promise.all([
          admin
            .from('profiles')
            .select('id, account_id, account_role, full_name, email')
            .eq('user_id', input.user_id)
            .maybeSingle(),
          admin
            .from('accounts')
            .select('id, name')
            .eq('owner_user_id', input.user_id)
            .maybeSingle(),
        ]);

      if (existingProf?.account_id && existingProf?.account_role) {
        return NextResponse.json(
          { error: 'User is already linked to a workspace' },
          { status: 409 }
        );
      }

      if (ownedAccount) {
        return NextResponse.json(
          { error: 'User already owns a workspace' },
          { status: 409 }
        );
      }

      const userEmail = authRes.user.email ?? existingProf?.email ?? '';
      const rawName =
        typeof authRes.user.user_metadata?.full_name === 'string'
          ? authRes.user.user_metadata.full_name.trim()
          : '';
      const fullName = rawName || existingProf?.full_name?.trim() || '';
      const workspaceName = fullName || userEmail || 'My account';

      const catalog = await loadPlanCatalog();
      const trialTier = catalog.trial.defaultTrialPlanTier;
      const trialPeriodEnd = computeTrialPeriodEnd(catalog.trial);
      const seatLimit = catalog.plans[trialTier].seatLimit;

      const { data: newAccount, error: accErr } = await admin
        .from('accounts')
        .insert({
          name: workspaceName,
          owner_user_id: input.user_id,
          subscription_status: 'trialing',
          plan_tier: trialTier,
          seat_limit: seatLimit,
          current_period_end: trialPeriodEnd,
          default_currency: 'INR',
          settings: { timezone: 'Asia/Kolkata' },
        })
        .select('id, name, plan_tier, seat_limit, current_period_end')
        .single();

      if (accErr || !newAccount) {
        console.error('[support/rescue] create account error:', accErr);
        return NextResponse.json(
          { error: 'Failed to create personal workspace' },
          { status: 500 }
        );
      }

      const { error: profErr } = await admin.from('profiles').upsert(
        {
          user_id: input.user_id,
          account_id: newAccount.id,
          account_role: 'owner',
          email: userEmail,
          full_name: fullName,
        },
        { onConflict: 'user_id' }
      );

      if (profErr) {
        console.error('[support/rescue] profile upsert error:', profErr);
        // Roll back the newly created personal account so retries never hit 23505
        const { error: rollbackErr } = await admin
          .from('accounts')
          .delete()
          .eq('id', newAccount.id);
        if (rollbackErr) {
          console.error(
            '[support/rescue] account rollback delete error:',
            rollbackErr
          );
        }
        return NextResponse.json(
          { error: 'Failed to link user profile to new workspace' },
          { status: 500 }
        );
      }

      await recordSuperAdminAudit({
        admin,
        operatorUserId,
        operatorEmail,
        action: 'user.rescued',
        targetAccountId: newAccount.id,
        targetEntity: 'user',
        targetId: input.user_id,
        metadata: {
          rescue_action: input.action,
          workspace_name: newAccount.name,
        },
        request,
      });

      return NextResponse.json({
        success: true,
        action: input.action,
        account: newAccount,
      });
    }

    if (input.action === 'attach_to_workspace') {
      const [
        { data: authRes, error: authErr },
        { data: account },
        { data: existingProf },
        { data: ownedAccount },
        { count: memberCount },
      ] = await Promise.all([
        admin.auth.admin.getUserById(input.user_id),
        admin
          .from('accounts')
          .select('id, name, seat_limit')
          .eq('id', input.account_id)
          .maybeSingle(),
        admin
          .from('profiles')
          .select('id, account_id, account_role, full_name, email')
          .eq('user_id', input.user_id)
          .maybeSingle(),
        admin
          .from('accounts')
          .select('id')
          .eq('owner_user_id', input.user_id)
          .maybeSingle(),
        admin
          .from('profiles')
          .select('*', { count: 'exact', head: true })
          .eq('account_id', input.account_id),
      ]);

      if (authErr || !authRes?.user) {
        return NextResponse.json(
          { error: 'Auth user not found' },
          { status: 404 }
        );
      }
      if (!account) {
        return NextResponse.json(
          { error: 'Target workspace not found' },
          { status: 404 }
        );
      }

      if (!input.force && (existingProf?.account_id || ownedAccount)) {
        return NextResponse.json(
          { error: 'User is already linked to or owns a workspace' },
          { status: 409 }
        );
      }

      const seatLimit =
        typeof account.seat_limit === 'number' ? account.seat_limit : null;
      const alreadyInTarget = existingProf?.account_id === account.id;
      if (
        !alreadyInTarget &&
        seatLimit !== null &&
        typeof memberCount === 'number' &&
        memberCount >= seatLimit
      ) {
        return NextResponse.json(
          { error: 'Target workspace has reached its seat limit' },
          { status: 409 }
        );
      }

      const userEmail = authRes.user.email ?? existingProf?.email ?? '';
      const rawName =
        typeof authRes.user.user_metadata?.full_name === 'string'
          ? authRes.user.user_metadata.full_name.trim()
          : '';
      const fullName = rawName || existingProf?.full_name?.trim() || '';

      const { error: profErr } = await admin.from('profiles').upsert(
        {
          user_id: input.user_id,
          account_id: account.id,
          account_role: input.account_role,
          email: userEmail,
          full_name: fullName,
        },
        { onConflict: 'user_id' }
      );

      if (profErr) {
        console.error('[support/rescue] attach profile error:', profErr);
        return NextResponse.json(
          { error: 'Failed to attach user to workspace' },
          { status: 500 }
        );
      }

      await recordSuperAdminAudit({
        admin,
        operatorUserId,
        operatorEmail,
        action: 'user.rescued',
        targetAccountId: account.id,
        targetEntity: 'user',
        targetId: input.user_id,
        metadata: {
          rescue_action: input.action,
          account_role: input.account_role,
        },
        request,
      });

      return NextResponse.json({
        success: true,
        action: input.action,
        account,
        account_role: input.account_role,
      });
    }

    if (input.action === 'toggle_availability') {
      const { data: updated, error } = await admin
        .from('profiles')
        .update({ is_available: input.is_available })
        .eq('user_id', input.user_id)
        .select('user_id, account_id, is_available')
        .maybeSingle();

      if (error) {
        return NextResponse.json(
          { error: 'Failed to update agent availability' },
          { status: 500 }
        );
      }
      if (!updated) {
        return NextResponse.json(
          { error: 'Profile not found' },
          { status: 404 }
        );
      }

      await recordSuperAdminAudit({
        admin,
        operatorUserId,
        operatorEmail,
        action: 'user.rescued',
        targetAccountId: updated.account_id ?? null,
        targetEntity: 'profile',
        targetId: input.user_id,
        metadata: {
          rescue_action: input.action,
          is_available: input.is_available,
        },
        request,
      });

      return NextResponse.json({
        success: true,
        action: input.action,
        profile: updated,
      });
    }

    if (input.action === 'revoke_invite') {
      const { data: deleted, error } = await admin
        .from('account_invitations')
        .delete()
        .eq('id', input.invitation_id)
        .is('accepted_at', null)
        .select('id, account_id')
        .maybeSingle();

      if (error) {
        return NextResponse.json(
          { error: 'Failed to revoke invitation' },
          { status: 500 }
        );
      }
      if (!deleted) {
        return NextResponse.json(
          { error: 'Pending invitation not found' },
          { status: 404 }
        );
      }

      await recordSuperAdminAudit({
        admin,
        operatorUserId,
        operatorEmail,
        action: 'user.rescued',
        targetAccountId: deleted.account_id,
        targetEntity: 'account_invitation',
        targetId: input.invitation_id,
        metadata: { rescue_action: input.action },
        request,
      });

      return NextResponse.json({ success: true, action: input.action });
    }

    // reissue_invite
    const { data: inv, error: invErr } = await admin
      .from('account_invitations')
      .select('id, account_id, role, label, accepted_at')
      .eq('id', input.invitation_id)
      .maybeSingle();

    if (invErr || !inv || inv.accepted_at) {
      return NextResponse.json(
        { error: 'Pending invitation not found' },
        { status: 404 }
      );
    }

    const { token, hash } = generateInviteToken();
    const expiresAt = inviteExpiresAt(input.expires_in_days).toISOString();

    const { error: updErr } = await admin
      .from('account_invitations')
      .update({
        token_hash: hash,
        expires_at: expiresAt,
      })
      .eq('id', input.invitation_id);

    if (updErr) {
      return NextResponse.json(
        { error: 'Failed to re-issue invitation' },
        { status: 500 }
      );
    }

    await recordSuperAdminAudit({
      admin,
      operatorUserId,
      operatorEmail,
      action: 'user.rescued',
      targetAccountId: inv.account_id,
      targetEntity: 'account_invitation',
      targetId: input.invitation_id,
      metadata: {
        rescue_action: input.action,
        expires_at: expiresAt,
      },
      request,
    });

    return NextResponse.json({
      success: true,
      action: input.action,
      invite_url: inviteUrl(token, resolveSiteBaseUrl(request)),
      expires_at: expiresAt,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
