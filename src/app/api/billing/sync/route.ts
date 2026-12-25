import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import {
  getLivePlanDefinition,
  resolveLivePlanTierFromPriceId,
} from '@/lib/billing/catalog';
import {
  isPlanTier,
  resolvePlanTier,
  type PlanTier,
} from '@/lib/billing/plans';
import { isSubscriptionBlocked } from '@/lib/billing/entitlements';
import { BillingConfigError, getStripeClientAsync } from '@/lib/billing/stripe';
import {
  SUB_CHECK_COOKIE_NAME,
  signSubCheckCookie,
} from '@/lib/billing/sub-cookie';
import { isHttpsRequest } from '@/lib/http/origin';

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

/**
 * POST /api/billing/sync
 *
 * Reconciles the caller's workspace subscription directly against Stripe.
 * Eliminates the race window when a blocked workspace returns from Stripe
 * Checkout (`/settings?tab=billing&billing=success&session_id=...`) before
 * the asynchronous `checkout.session.completed` webhook arrives.
 */
export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await requireRole('owner');
  } catch (err) {
    return toErrorResponse(err);
  }

  let stripe: Stripe;
  try {
    stripe = await getStripeClientAsync();
  } catch (err) {
    if (err instanceof BillingConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    throw err;
  }

  const body = (await request.json().catch(() => ({}))) as {
    session_id?: unknown;
  };
  const sessionId =
    typeof body.session_id === 'string' && body.session_id.trim()
      ? body.session_id.trim()
      : null;

  try {
    let subscription: Stripe.Subscription | null = null;
    let customerId: string | null = null;
    let sessionPlanTier: PlanTier | null = null;

    if (sessionId) {
      const session = await stripe.checkout.sessions.retrieve(sessionId, {
        expand: ['subscription'],
      });
      if (
        session.client_reference_id &&
        session.client_reference_id !== ctx.accountId
      ) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      customerId =
        typeof session.customer === 'string'
          ? session.customer
          : (session.customer?.id ?? null);
      if (isPlanTier(session.metadata?.plan_tier)) {
        sessionPlanTier = session.metadata.plan_tier;
      }
      if (session.subscription) {
        subscription =
          typeof session.subscription === 'string'
            ? await stripe.subscriptions.retrieve(session.subscription, {
                expand: ['items.data'],
              })
            : session.subscription;
      }
    }

    if (!subscription) {
      const { data: accountRow } = await ctx.supabase
        .from('accounts')
        .select('stripe_customer_id, stripe_subscription_id')
        .eq('id', ctx.accountId)
        .maybeSingle();

      customerId = customerId ?? accountRow?.stripe_customer_id ?? null;

      if (accountRow?.stripe_subscription_id) {
        subscription = await stripe.subscriptions.retrieve(
          accountRow.stripe_subscription_id,
          { expand: ['items.data'] }
        );
      } else if (customerId) {
        const list = await stripe.subscriptions.list({
          customer: customerId,
          status: 'all',
          limit: 5,
          expand: ['data.items.data'],
        });
        subscription =
          list.data.find(
            (s) => s.status === 'active' || s.status === 'trialing'
          ) ??
          list.data[0] ??
          null;
      }
    }

    if (!subscription) {
      return NextResponse.json(
        {
          synced: false,
          subscription_status: ctx.account.subscription_status,
          plan_tier: ctx.account.plan_tier,
        },
        { status: 200 }
      );
    }

    const mappedStatus =
      mapStripeSubscriptionStatus(subscription.status) ??
      ctx.account.subscription_status;
    const priceId = subscription.items?.data?.[0]?.price?.id;
    const resolvedTier = resolvePlanTier(
      (await resolveLivePlanTierFromPriceId(priceId)) ??
        (isPlanTier(subscription.metadata?.plan_tier)
          ? subscription.metadata.plan_tier
          : sessionPlanTier) ??
        ctx.account.plan_tier
    );
    const plan = await getLivePlanDefinition(resolvedTier);
    const periodEnd = subscription.items?.data?.[0]?.current_period_end;
    const periodEndIso =
      typeof periodEnd === 'number'
        ? new Date(periodEnd * 1000).toISOString()
        : null;

    const admin = supabaseAdmin();
    const { error: updateErr } = await admin
      .from('accounts')
      .update({
        subscription_status: mappedStatus,
        plan_tier: resolvedTier,
        seat_limit: plan.seatLimit,
        stripe_subscription_id: subscription.id,
        ...(customerId && { stripe_customer_id: customerId }),
        ...(periodEndIso && { current_period_end: periodEndIso }),
      })
      .eq('id', ctx.accountId);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    const response = NextResponse.json(
      {
        synced: true,
        subscription_status: mappedStatus,
        plan_tier: resolvedTier,
      },
      { status: 200 }
    );

    if (isSubscriptionBlocked(mappedStatus, periodEndIso)) {
      response.cookies.delete(SUB_CHECK_COOKIE_NAME);
    } else {
      const signed = await signSubCheckCookie({
        userId: ctx.userId,
        status: mappedStatus,
      });
      if (signed) {
        response.cookies.set(SUB_CHECK_COOKIE_NAME, signed, {
          path: '/',
          httpOnly: true,
          sameSite: 'lax',
          secure: isHttpsRequest(request),
          maxAge: 60,
        });
      }
    }

    return response;
  } catch (err) {
    console.error('[billing/sync] error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
