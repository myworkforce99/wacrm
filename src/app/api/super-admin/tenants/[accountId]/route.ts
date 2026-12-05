import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';

const UpdateTenantSchema = z.object({
  subscription_status: z
    .enum(['trialing', 'active', 'past_due', 'canceled', 'paused'])
    .optional(),
  plan_tier: z.enum(['starter', 'growth', 'pro']).optional(),
  seat_limit: z.number().int().min(1).max(1000).optional(),
  current_period_end: z.string().datetime().nullable().optional(),
  ai_monthly_token_limit: z.number().int().min(0).nullable().optional(),
});

type Params = { params: Promise<{ accountId: string }> };

/**
 * PATCH /api/super-admin/tenants/[accountId]
 *
 * Manual billing/plan/trial/quota overrides for customer support and ops.
 */
export async function PATCH(request: Request, { params }: Params) {
  try {
    const { admin } = await requireSuperAdmin();
    const { accountId } = await params;

    const body = await request.json().catch(() => null);
    const parsed = UpdateTenantSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const updates = parsed.data;
    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: 'No fields to update' },
        { status: 400 }
      );
    }

    const { data, error } = await admin
      .from('accounts')
      .update(updates)
      .eq('id', accountId)
      .select(
        'id, name, subscription_status, plan_tier, seat_limit, current_period_end, ai_monthly_token_limit'
      )
      .maybeSingle();

    if (error) {
      console.error('[super-admin/tenants PATCH] error:', error);
      return NextResponse.json(
        { error: 'Failed to update workspace' },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: 'Workspace not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({ tenant: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
