import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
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
import {
  BillingConfigError,
  getStripeClientAsync,
  getStripeWebhookSecretAsync,
} from '@/lib/billing/stripe';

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

export async function POST(request: Request) {
  let stripe: Stripe;
  let webhookSecret: string;
  try {
    [stripe, webhookSecret] = await Promise.all([
      getStripeClientAsync(),
      getStripeWebhookSecretAsync(),
    ]);
  } catch (err) {
    if (err instanceof BillingConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    throw err;
  }

  const rawBody = await request.text();
  const signature = request.headers.get('stripe-signature');

  if (!signature) {
    return NextResponse.json(
      { error: 'Missing stripe-signature header' },
      { status: 400 }
    );
  }

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    console.error(
      '[billing/webhook] signature verification failed:',
      err instanceof Error ? err.message : String(err)
    );
    return NextResponse.json(
      { error: 'Webhook signature verification failed' },
      { status: 400 }
    );
  }

  const supabase = supabaseAdmin();

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const accountId = session.client_reference_id;

        if (!accountId) {
          console.error(
            '[billing/webhook] Missing client_reference_id in session',
            session.id
          );
          break;
        }

        let planTier: PlanTier | null = isPlanTier(session.metadata?.plan_tier)
          ? session.metadata.plan_tier
          : null;

        // Retrieve the subscription to get the current period end and
        // (when metadata lacks plan_tier) the subscribed price ID.
        // In Stripe API 2026-08-26.dahlia, current_period_end lives on each
        // subscription item (subscription.items.data[0].current_period_end).
        let current_period_end: Date | null = null;
        let subStatus: AccountSubStatus = 'active';
        if (session.subscription) {
          const subscriptionId =
            typeof session.subscription === 'string'
              ? session.subscription
              : session.subscription.id;
          const subscription = await stripe.subscriptions.retrieve(
            subscriptionId,
            {
              expand: ['items.data'],
            }
          );
          const periodEnd = subscription.items?.data?.[0]?.current_period_end;
          if (typeof periodEnd === 'number') {
            current_period_end = new Date(periodEnd * 1000);
          }
          if (!planTier) {
            const priceId = subscription.items?.data?.[0]?.price?.id;
            planTier = await resolveLivePlanTierFromPriceId(priceId);
          }
          const mapped = mapStripeSubscriptionStatus(subscription.status);
          if (mapped) {
            subStatus = mapped;
          }
        }

        const resolvedTier = resolvePlanTier(planTier);
        const plan = await getLivePlanDefinition(resolvedTier);

        const { error } = await supabase
          .from('accounts')
          .update({
            subscription_status: subStatus,
            stripe_customer_id:
              typeof session.customer === 'string'
                ? session.customer
                : session.customer?.id,
            stripe_subscription_id:
              typeof session.subscription === 'string'
                ? session.subscription
                : session.subscription?.id,
            plan_tier: resolvedTier,
            seat_limit: plan.seatLimit,
            ...(current_period_end && {
              current_period_end: current_period_end.toISOString(),
            }),
          })
          .eq('id', accountId);

        if (error) {
          console.error(
            '[billing/webhook] Database update error:',
            error.message
          );
          return NextResponse.json({ error: error.message }, { status: 500 });
        }
        break;
      }

      case 'customer.subscription.updated': {
        const subscription = event.data.object as Stripe.Subscription;
        const priceId = subscription.items?.data?.[0]?.price?.id;
        const resolvedTier: PlanTier | null =
          (await resolveLivePlanTierFromPriceId(priceId)) ??
          (isPlanTier(subscription.metadata?.plan_tier)
            ? subscription.metadata.plan_tier
            : null);

        const mappedStatus = mapStripeSubscriptionStatus(subscription.status);
        const periodEnd = subscription.items?.data?.[0]?.current_period_end;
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

        if (Object.keys(updatePayload).length === 0) break;

        const { error } = await supabase
          .from('accounts')
          .update(updatePayload)
          .eq('stripe_subscription_id', subscription.id);

        if (error) {
          console.error(
            '[billing/webhook] Database update error (subscription.updated):',
            error.message
          );
          return NextResponse.json({ error: error.message }, { status: 500 });
        }
        break;
      }

      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice;
        const subRef = invoice.parent?.subscription_details?.subscription;
        const subscriptionId =
          typeof subRef === 'string'
            ? subRef
            : ((subRef as Stripe.Subscription | undefined)?.id ?? null);

        if (!subscriptionId) break;

        const periodEnd = invoice.lines.data[0]?.period?.end;
        if (!periodEnd) break;

        const { error } = await supabase
          .from('accounts')
          .update({
            current_period_end: new Date(periodEnd * 1000).toISOString(),
            subscription_status: 'active',
          })
          .eq('stripe_subscription_id', subscriptionId);

        if (error) {
          console.error(
            '[billing/webhook] Database update error (payment_succeeded):',
            error.message
          );
          return NextResponse.json({ error: error.message }, { status: 500 });
        }
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        const subRef = invoice.parent?.subscription_details?.subscription;
        const subscriptionId =
          typeof subRef === 'string'
            ? subRef
            : ((subRef as Stripe.Subscription | undefined)?.id ?? null);

        if (!subscriptionId) break;

        const { error } = await supabase
          .from('accounts')
          .update({ subscription_status: 'past_due' })
          .eq('stripe_subscription_id', subscriptionId);

        if (error)
          console.error(
            '[billing/webhook] DB error (payment_failed):',
            error.message
          );
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        const { error } = await supabase
          .from('accounts')
          .update({ subscription_status: 'canceled' })
          .eq('stripe_subscription_id', subscription.id);

        if (error)
          console.error('[billing/webhook] DB error (deleted):', error.message);
        break;
      }

      case 'customer.subscription.paused': {
        const subscription = event.data.object as Stripe.Subscription;
        const { error } = await supabase
          .from('accounts')
          .update({ subscription_status: 'paused' })
          .eq('stripe_subscription_id', subscription.id);

        if (error)
          console.error('[billing/webhook] DB error (paused):', error.message);
        break;
      }

      default:
        console.log('[billing/webhook] unhandled event type:', event.type);
    }

    return NextResponse.json({ received: true }, { status: 200 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[billing/webhook] processing error:', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
