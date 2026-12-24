import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { getLiveStripePriceIdForTier } from '@/lib/billing/catalog';
import { isPlanTier } from '@/lib/billing/plans';
import { BillingConfigError, getStripeClient } from '@/lib/billing/stripe';
import { getRequestOrigin } from '@/lib/http/origin';

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await requireRole('owner');
  } catch (err) {
    return toErrorResponse(err);
  }

  let stripe;
  try {
    stripe = getStripeClient();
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

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      payment_method_types: ['card'],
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
