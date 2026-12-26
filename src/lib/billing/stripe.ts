import Stripe from 'stripe';
import { getPlatformStripeConfig } from '@/lib/platform/config';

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
export function getStripeClient(overrideSecretKey?: string | null): Stripe {
  const secretKey =
    overrideSecretKey !== undefined
      ? overrideSecretKey?.trim()
      : process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    console.error('[billing] STRIPE_SECRET_KEY is not configured');
    throw new BillingConfigError('Billing is not configured');
  }
  return new Stripe(secretKey, {
    apiVersion: '2026-08-26.dahlia',
  });
}

/**
 * Async Stripe client resolver checking `platform_settings` encrypted
 * secrets first, then `process.env.STRIPE_SECRET_KEY`.
 */
export async function getStripeClientAsync(): Promise<Stripe> {
  const cfg = await getPlatformStripeConfig();
  return getStripeClient(cfg.secretKey);
}

/**
 * Resolve the Stripe webhook signing secret, failing closed when unset.
 */
export function getStripeWebhookSecret(overrideSecret?: string | null): string {
  const webhookSecret =
    overrideSecret !== undefined
      ? overrideSecret?.trim()
      : process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    console.error('[billing/webhook] STRIPE_WEBHOOK_SECRET is not configured');
    throw new BillingConfigError('Webhook secret is not configured');
  }
  return webhookSecret;
}

/**
 * Async Stripe webhook signing secret resolver checking `platform_settings`
 * encrypted secrets first, then `process.env.STRIPE_WEBHOOK_SECRET`.
 */
export async function getStripeWebhookSecretAsync(): Promise<string> {
  const cfg = await getPlatformStripeConfig();
  return getStripeWebhookSecret(cfg.webhookSecret);
}

export async function getStripePaymentMethodTypesAsync(): Promise<
  Stripe.Checkout.SessionCreateParams.PaymentMethodType[] | undefined
> {
  const cfg = await getPlatformStripeConfig();
  const raw = cfg.paymentMethodTypes;
  if (!raw) return undefined;
  const parsed = raw
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean) as Stripe.Checkout.SessionCreateParams.PaymentMethodType[];
  return parsed.length > 0 ? parsed : undefined;
}
