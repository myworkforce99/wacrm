import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { recordSuperAdminAudit } from '@/lib/super-admin/audit';
import {
  getLivePlanDefinition,
  resolveLivePlanTierFromPriceId,
} from '@/lib/billing/catalog';
import { isPlanTier, type PlanTier } from '@/lib/billing/plans';
import { BillingConfigError, getStripeClientAsync } from '@/lib/billing/stripe';

type AccountSubStatus =
  'trialing' | 'active' | 'past_due' | 'canceled' | 'paused';

function mapStripeSubscriptionStatus(
  status: string | null | undefined
): AccountSubStatus | null {
  switch (status) {
    case 'active':
    case 'trialing':
    case 'past_due':
    case 'canceled':
    case 'paused':
      return status;
    case 'unpaid':
      return 'past_due';
    case 'incomplete_expired':
      return 'canceled';
    default:
      return null;
  }
}

type Params = { params: Promise<{ accountId: string }> };

/**
 * POST /api/super-admin/tenants/[accountId]/sync-stripe
 *
 * Re-syncs an account's billing status, plan_tier, seat_limit, and
 * current_period_end directly from Stripe's live Subscription object.
 * Useful when a Stripe webhook was missed or delayed.
 */
export async function POST(request: Request, { params }: Params) {
  try {
    const { admin, userId, email } = await requireSuperAdmin();
    const { accountId } = await params;

    const { data: account, error: fetchErr } = await admin
      .from('accounts')
      .select('id, name, stripe_subscription_id, stripe_customer_id')
      .eq('id', accountId)
      .maybeSingle();

    if (fetchErr) {
      console.error('[super-admin/sync-stripe POST] fetch error:', fetchErr);
      return NextResponse.json(
        { error: 'Failed to load workspace' },
        { status: 500 }
      );
    }

    if (!account) {
      return NextResponse.json(
        { error: 'Workspace not found' },
        { status: 404 }
      );
    }

    if (!account.stripe_subscription_id) {
      return NextResponse.json(
        { error: 'Workspace has no linked Stripe subscription ID' },
        { status: 400 }
      );
    }

    let stripe;
    try {
      stripe = await getStripeClientAsync();
    } catch (err) {
      if (err instanceof BillingConfigError) {
        return NextResponse.json({ error: err.message }, { status: 503 });
      }
      throw err;
    }

    const subscription = await stripe.subscriptions.retrieve(
      account.stripe_subscription_id,
      { expand: ['items.data'] }
    );

    const priceId = subscription.items?.data?.[0]?.price?.id;
    const resolvedTier: PlanTier | null =
      (await resolveLivePlanTierFromPriceId(priceId)) ??
      (isPlanTier(subscription.metadata?.plan_tier)
        ? subscription.metadata.plan_tier
        : null);

    const mappedStatus = mapStripeSubscriptionStatus(subscription.status);
    const periodEnd =
      subscription.items?.data?.[0]?.current_period_end ??
      (subscription as { current_period_end?: number }).current_period_end;

    const resolvedSeatLimit = resolvedTier
      ? (await getLivePlanDefinition(resolvedTier)).seatLimit
      : null;

    const updatePayload: Record<string, unknown> = {
      ...(mappedStatus && { subscription_status: mappedStatus }),
      ...(resolvedTier &&
        resolvedSeatLimit !== null && {
          plan_tier: resolvedTier,
          seat_limit: resolvedSeatLimit,
        }),
      ...(typeof periodEnd === 'number' && {
        current_period_end: new Date(periodEnd * 1000).toISOString(),
      }),
    };

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json(
        { error: 'No mappable billing fields returned by Stripe' },
        { status: 422 }
      );
    }

    const { data: updated, error: updErr } = await admin
      .from('accounts')
      .update(updatePayload)
      .eq('id', accountId)
      .select(
        'id, name, subscription_status, plan_tier, seat_limit, current_period_end, stripe_customer_id, stripe_subscription_id, ai_monthly_token_limit'
      )
      .maybeSingle();

    if (updErr || !updated) {
      console.error('[super-admin/sync-stripe POST] update error:', updErr);
      return NextResponse.json(
        { error: 'Failed to update workspace from Stripe' },
        { status: 500 }
      );
    }

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail: email,
      action: 'tenant.stripe_synced',
      targetAccountId: accountId,
      targetEntity: 'account',
      targetId: accountId,
      metadata: {
        stripe_subscription_id: account.stripe_subscription_id,
        stripe_status: subscription.status,
        ...updatePayload,
      },
      request,
    });

    return NextResponse.json({
      tenant: updated,
      stripe_status: subscription.status,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
