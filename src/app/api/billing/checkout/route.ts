import type Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { getLiveStripePriceIdForTier } from '@/lib/billing/catalog';
import { isPlanTier } from '@/lib/billing/plans';
import {
  BillingConfigError,
  getStripeClientAsync,
  getStripePaymentMethodTypesAsync,
} from '@/lib/billing/stripe';
import { getRequestOrigin } from '@/lib/http/origin';

/**
 * Resolve optional `STRIPE_PAYMENT_METHOD_TYPES` override (comma-separated).
 * When unset, `payment_method_types` is omitted so Stripe Checkout uses
 * Dashboard-configured Dynamic Payment Methods (cards, UPI/wallets, Link)
 * appropriate for the Price's currency (`INR` / `USD`).
 */
export function resolveCheckoutPaymentMethodTypes():
  Stripe.Checkout.SessionCreateParams.PaymentMethodType[] | undefined {
  const raw = process.env.STRIPE_PAYMENT_METHOD_TYPES?.trim();
  if (!raw) return undefined;
  const parsed = raw
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean) as Stripe.Checkout.SessionCreateParams.PaymentMethodType[];
  return parsed.length > 0 ? parsed : undefined;
}

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await requireRole('owner');
  } catch (err) {
    return toErrorResponse(err);
  }

  let stripe;
  try {
    stripe = await getStripeClientAsync();
  } catch (err) {
    if (err instanceof BillingConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    throw err;
  }

  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const plan_tier = body.plan_tier;
  if (!isPlanTier(plan_tier)) {
    return NextResponse.json({ error: 'Invalid plan_tier' }, { status: 400 });
  }

  const priceId = await getLiveStripePriceIdForTier(plan_tier);

  if (!priceId) {
    return NextResponse.json(
      { error: 'Price ID not configured' },
      { status: 500 }
    );
  }

  const baseUrl = getRequestOrigin(request);
  const paymentMethodTypes =
    (await getStripePaymentMethodTypesAsync()) ??
    resolveCheckoutPaymentMethodTypes();

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      ...(paymentMethodTypes
        ? { payment_method_types: paymentMethodTypes }
        : {}),
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      client_reference_id: ctx.accountId,
      metadata: {
        plan_tier,
      },
      subscription_data: {
        metadata: {
          plan_tier,
          account_id: ctx.accountId,
        },
      },
      success_url: `${baseUrl}/settings?tab=billing&billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/settings?tab=billing`,
    });

    return NextResponse.json({ url: session.url }, { status: 200 });
  } catch (err) {
    console.error('[billing/checkout] error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
