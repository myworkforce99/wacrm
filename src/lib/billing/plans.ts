// ============================================================
// Central commercial plan catalog.
//
// Single source of truth for Starter / Growth / Pro limits, quotas,
// and feature entitlements across Stripe webhooks, API route gates,
// AI token metering, and the Billing UI.
// ============================================================

export type PlanTier = 'starter' | 'growth' | 'pro';

export const PLAN_TIERS: readonly PlanTier[] = ['starter', 'growth', 'pro'];

export type PlanFeature =
  | 'ai_drafts'
  | 'ai_auto_reply'
  | 'broadcasts'
  | 'flows'
  | 'social_media'
  | 'api_access';

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  description?: string;
  currency?: string;
  /** Catalog monthly price used for pricing display and MRR estimation. */
  monthlyPriceUsd: number;
  seatLimit: number;
  monthlyAiTokens: number;
  maxBroadcastRecipients: number;
  maxSocialAccounts: number;
  features: Record<PlanFeature, boolean>;
  isPopular?: boolean;
  isVisible?: boolean;
  sortOrder?: number;
}

export type TrialExpiryMode = 'days' | 'none';

export interface TrialDefaultsConfig {
  defaultTrialDays: number;
  defaultTrialPlanTier: PlanTier;
  trialExpiryMode: TrialExpiryMode;
}

export interface PublicPlanDefinition extends PlanDefinition {
  description: string;
  currency: string;
  isPopular: boolean;
  isVisible: boolean;
  sortOrder: number;
  updatedAt: string | null;
}

export interface PublicBillingCatalog {
  plans: Record<PlanTier, PublicPlanDefinition>;
  orderedPlans: PublicPlanDefinition[];
  trial: TrialDefaultsConfig;
  fetchedAt: string | null;
}

/**
 * Compute `current_period_end` ISO timestamp for a newly created account.
 * When mode is `'none'` or days <= 0, sets expiry 1s in the past so the
 * subscription gate immediately prompts the user to select a plan.
 */
export function computeTrialPeriodEnd(
  trial: TrialDefaultsConfig,
  nowMs = Date.now()
): string {
  if (trial.trialExpiryMode === 'none' || trial.defaultTrialDays <= 0) {
    return new Date(nowMs - 1000).toISOString();
  }
  return new Date(
    nowMs + trial.defaultTrialDays * 24 * 60 * 60 * 1000
  ).toISOString();
}

export function formatPlanPrice(
  amount: number,
  currency = 'INR',
  locale?: string
): string {
  const code = (currency || 'INR').toUpperCase();
  const resolvedLocale = locale ?? (code === 'INR' ? 'en-IN' : 'en-US');
  const hasFraction = Math.abs(amount - Math.round(amount)) > 0.001;
  try {
    return new Intl.NumberFormat(resolvedLocale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: hasFraction ? 2 : 0,
    }).format(amount);
  } catch {
    return `${code} ${hasFraction ? amount.toFixed(2) : Math.round(amount)}`;
  }
}

/**
 * Default India-first plans (Starter ₹2,499, Growth ₹5,999, Pro ₹14,999 INR).
 * Used as fallback when `plan_configs` is unavailable (unit tests / offline).
 */
export const PLANS: Record<PlanTier, PlanDefinition> = {
  starter: {
    id: 'starter',
    name: 'Starter',
    currency: 'INR',
    monthlyPriceUsd: 2499,
    seatLimit: 3,
    monthlyAiTokens: 50_000,
    maxBroadcastRecipients: 0,
    maxSocialAccounts: 0,
    features: {
      ai_drafts: true,
      ai_auto_reply: false,
      broadcasts: false,
      flows: false,
      social_media: false,
      api_access: false,
    },
  },
  growth: {
    id: 'growth',
    name: 'Growth',
    currency: 'INR',
    monthlyPriceUsd: 5999,
    seatLimit: 10,
    monthlyAiTokens: 500_000,
    maxBroadcastRecipients: 500,
    maxSocialAccounts: 2,
    features: {
      ai_drafts: true,
      ai_auto_reply: true,
      broadcasts: true,
      flows: true,
      social_media: true,
      api_access: false,
    },
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    currency: 'INR',
    monthlyPriceUsd: 14999,
    seatLimit: 25,
    monthlyAiTokens: 2_000_000,
    maxBroadcastRecipients: 1000,
    maxSocialAccounts: 10,
    features: {
      ai_drafts: true,
      ai_auto_reply: true,
      broadcasts: true,
      flows: true,
      social_media: true,
      api_access: true,
    },
  },
};

export function isPlanTier(value: unknown): value is PlanTier {
  return value === 'starter' || value === 'growth' || value === 'pro';
}

export function resolvePlanTier(value: unknown): PlanTier {
  return isPlanTier(value) ? value : 'starter';
}

export function getPlanDefinition(
  tier: string | null | undefined
): PlanDefinition {
  return PLANS[resolvePlanTier(tier)];
}

export function hasPlanFeature(
  tier: string | null | undefined,
  feature: PlanFeature
): boolean {
  return getPlanDefinition(tier).features[feature];
}

export function minimumPlanForFeature(feature: PlanFeature): PlanTier {
  for (const tier of PLAN_TIERS) {
    if (PLANS[tier].features[feature]) {
      return tier;
    }
  }
  return 'pro';
}

export function getNextPlanTier(
  tier: string | null | undefined
): PlanTier | null {
  const current = resolvePlanTier(tier);
  if (current === 'starter') return 'growth';
  if (current === 'growth') return 'pro';
  return null;
}

export function getStripePriceIdForTier(tier: PlanTier): string | null {
  let raw: string | undefined;
  switch (tier) {
    case 'starter':
      raw = process.env.STRIPE_STARTER_PRICE_ID;
      break;
    case 'growth':
      raw = process.env.STRIPE_GROWTH_PRICE_ID;
      break;
    case 'pro':
      raw = process.env.STRIPE_PRO_PRICE_ID;
      break;
  }
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

export function resolvePlanTierFromPriceId(
  priceId: string | null | undefined
): PlanTier | null {
  const normalized = priceId?.trim();
  if (!normalized) return null;

  for (const tier of PLAN_TIERS) {
    const configured = getStripePriceIdForTier(tier);
    if (configured && configured === normalized) {
      return tier;
    }
  }
  return null;
}
