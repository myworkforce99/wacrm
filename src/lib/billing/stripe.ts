import Stripe from 'stripe';

export class BillingConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BillingConfigError';
  }
}

/**
 * Lazily construct a Stripe client, failing closed when `STRIPE_SECRET_KEY`
 * is missing instead of silently falling back to a dummy key.
 */
export function getStripeClient(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    console.error('[billing] STRIPE_SECRET_KEY is not configured');
    throw new BillingConfigError('Billing is not configured');
  }
  return new Stripe(secretKey, {
    apiVersion: '2026-08-26.dahlia',
  });
}

/**
 * Resolve the Stripe webhook signing secret, failing closed when unset.
 */
export function getStripeWebhookSecret(): string {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    console.error('[billing/webhook] STRIPE_WEBHOOK_SECRET is not configured');
    throw new BillingConfigError('Webhook secret is not configured');
  }
  return webhookSecret;
}
