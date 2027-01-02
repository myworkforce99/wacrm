import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { BillingConfigError, getStripeClientAsync } from '@/lib/billing/stripe';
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
    stripe = await getStripeClientAsync();
  } catch (err) {
    if (err instanceof BillingConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    throw err;
  }

  try {
    const { data: account, error } = await ctx.supabase
      .from('accounts')
      .select('stripe_customer_id')
      .eq('id', ctx.accountId)
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (!account || !account.stripe_customer_id) {
      return NextResponse.json(
        { error: 'No active subscription found.' },
        { status: 400 }
      );
    }

    const baseUrl = getRequestOrigin(request);

    const session = await stripe.billingPortal.sessions.create({
      customer: account.stripe_customer_id,
      return_url: `${baseUrl}/settings?tab=billing&portal_return=1`,
    });

    return NextResponse.json({ url: session.url }, { status: 200 });
  } catch (err) {
    console.error('[billing/portal] error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
