import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';

/**
 * POST /api/account/install-presets (admin+)
 *
 * Idempotently installs any missing default real-estate presets for the
 * caller's workspace (pipeline, automations, draft qualifier flow, tags,
 * custom fields, text + interactive quick replies, default cost sheet,
 * and lost reasons) via the `service_role`-only
 * `seed_re_presets_for_account` RPC. Existing custom records are never
 * overwritten or deleted.
 */
export async function POST() {
  try {
    const ctx = await requireRole('admin');
    const limit = checkRateLimit(
      `admin:install-presets:${ctx.userId}`,
      RATE_LIMITS.adminAction
    );
    if (!limit.success) return rateLimitResponse(limit);

    const admin = supabaseAdmin();
    const { error: rpcErr } = await admin.rpc('seed_re_presets_for_account', {
      p_account_id: ctx.accountId,
      p_user_id: ctx.userId,
    });

    if (rpcErr) {
      console.error('[POST /api/account/install-presets] rpc error:', rpcErr);
      return NextResponse.json(
        { error: 'Failed to install missing presets' },
        { status: 500 }
      );
    }

    const [tagsRes, fieldsRes, qrsRes, autosRes, reasonsRes, accountRes] =
      await Promise.all([
        admin
          .from('tags')
          .select('id', { count: 'exact', head: true })
          .eq('account_id', ctx.accountId),
        admin
          .from('custom_fields')
          .select('id', { count: 'exact', head: true })
          .eq('account_id', ctx.accountId),
        admin
          .from('quick_replies')
          .select('id', { count: 'exact', head: true })
          .eq('account_id', ctx.accountId),
        admin
          .from('automations')
          .select('id', { count: 'exact', head: true })
          .eq('account_id', ctx.accountId),
        admin
          .from('lost_reasons')
          .select('id', { count: 'exact', head: true })
          .eq('account_id', ctx.accountId),
        admin
          .from('accounts')
          .select('cost_sheet_template_id')
          .eq('id', ctx.accountId)
          .maybeSingle(),
      ]);

    return NextResponse.json({
      ok: true,
      counts: {
        tags: tagsRes.count ?? 0,
        custom_fields: fieldsRes.count ?? 0,
        quick_replies: qrsRes.count ?? 0,
        automations: autosRes.count ?? 0,
        lost_reasons: reasonsRes.count ?? 0,
        cost_sheet_configured: Boolean(
          (accountRes.data as { cost_sheet_template_id?: string | null } | null)
            ?.cost_sheet_template_id
        ),
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
