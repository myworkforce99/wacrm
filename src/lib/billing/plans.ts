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
  /** Catalog monthly USD price used for pricing display and MRR estimation. */
  monthlyPriceUsd: number;
  seatLimit: number;
  monthlyAiTokens: number;
  maxBroadcastRecipients: number;
  maxSocialAccounts: number;
  features: Record<PlanFeature, boolean>;
}

export const PLANS: Record<PlanTier, PlanDefinition> = {
  starter: {
    id: 'starter',
    name: 'Starter',
    monthlyPriceUsd: 49,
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
    monthlyPriceUsd: 129,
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
    monthlyPriceUsd: 299,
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
