import { getSuperAdminClient } from '@/lib/auth/super-admin';
import {
  PLANS,
  PLAN_TIERS,
  type PlanDefinition,
  type PlanFeature,
  type PlanTier,
  type PublicBillingCatalog,
  type PublicPlanDefinition,
  type TrialDefaultsConfig,
  type TrialExpiryMode,
  computeTrialPeriodEnd,
  formatPlanPrice,
  getStripePriceIdForTier,
  isPlanTier,
  resolvePlanTier,
} from './plans';
import {
  type AccountEntitlementSubject,
  PlanGateError,
  requireActiveSubscription,
} from './entitlements';

export type {
  PublicBillingCatalog,
  PublicPlanDefinition,
  TrialDefaultsConfig,
  TrialExpiryMode,
};
export { computeTrialPeriodEnd, formatPlanPrice };

export interface LivePlanDefinition extends PlanDefinition {
  description: string;
  currency: string;
  isPopular: boolean;
  isVisible: boolean;
  sortOrder: number;
  stripePriceId: string | null;
  updatedAt: string | null;
}

export interface LiveBillingCatalog {
  plans: Record<PlanTier, LivePlanDefinition>;
  trial: TrialDefaultsConfig;
  fetchedAt: string | null;
}

const DEFAULT_DESCRIPTIONS: Record<PlanTier, string> = {
  starter:
    'Essential WhatsApp inbox, RERA inventory, and AI drafts for growing brokerages.',
  growth:
    'Automated WhatsApp flows, broadcasts, AI auto-reply, and social publishing for real estate teams.',
  pro: 'Full brokerage scale with API access, higher limits, and priority operations.',
};

const DEFAULT_SORT_ORDER: Record<PlanTier, number> = {
  starter: 1,
  growth: 2,
  pro: 3,
};

const DEFAULT_TRIAL_CONFIG: TrialDefaultsConfig = {
  defaultTrialDays: 14,
  defaultTrialPlanTier: 'starter',
  trialExpiryMode: 'days',
};

const CACHE_TTL_MS = 5_000;

let cachedCatalog: {
  value: LiveBillingCatalog;
  expiresAt: number;
} | null = null;

function buildFallbackPlan(tier: PlanTier): LivePlanDefinition {
  const base = PLANS[tier];
  return {
    ...base,
    description: DEFAULT_DESCRIPTIONS[tier],
    currency: 'INR',
    isPopular: tier === 'growth',
    isVisible: true,
    sortOrder: DEFAULT_SORT_ORDER[tier],
    stripePriceId: getStripePriceIdForTier(tier),
    updatedAt: null,
  };
}

export function buildFallbackCatalog(): LiveBillingCatalog {
  return {
    plans: {
      starter: buildFallbackPlan('starter'),
      growth: buildFallbackPlan('growth'),
      pro: buildFallbackPlan('pro'),
    },
    trial: { ...DEFAULT_TRIAL_CONFIG },
    fetchedAt: null,
  };
}

/** Invalidate the server-side billing catalog cache after a Super Admin edit. */
export function invalidatePlanCatalogCache(): void {
  cachedCatalog = null;
}

function normalizeFeatures(
  tier: PlanTier,
  raw: unknown
): Record<PlanFeature, boolean> {
  const defaults = PLANS[tier].features;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...defaults };
  }
  const obj = raw as Record<string, unknown>;
  return {
    ai_drafts:
      typeof obj.ai_drafts === 'boolean' ? obj.ai_drafts : defaults.ai_drafts,
    ai_auto_reply:
      typeof obj.ai_auto_reply === 'boolean'
        ? obj.ai_auto_reply
        : defaults.ai_auto_reply,
    broadcasts:
      typeof obj.broadcasts === 'boolean'
        ? obj.broadcasts
        : defaults.broadcasts,
    flows: typeof obj.flows === 'boolean' ? obj.flows : defaults.flows,
    social_media:
      typeof obj.social_media === 'boolean'
        ? obj.social_media
        : defaults.social_media,
    api_access:
      typeof obj.api_access === 'boolean'
        ? obj.api_access
        : defaults.api_access,
  };
}

interface PlanConfigRow {
  id: string;
  name: string | null;
  description: string | null;
  currency: string | null;
  monthly_price: number | string | null;
  seat_limit: number | null;
  monthly_ai_tokens: number | string | null;
  max_broadcast_recipients: number | null;
  max_social_accounts: number | null;
  features: unknown;
  stripe_price_id: string | null;
  is_popular: boolean | null;
  is_visible: boolean | null;
  sort_order: number | null;
  updated_at: string | null;
}

function mergePlanRow(
  tier: PlanTier,
  row: PlanConfigRow | undefined
): LivePlanDefinition {
  const fallback = buildFallbackPlan(tier);
  if (!row) return fallback;

  const parsedPrice = Number(row.monthly_price);
  const parsedSeats = Number(row.seat_limit);
  const parsedTokens = Number(row.monthly_ai_tokens);
  const parsedBroadcasts = Number(row.max_broadcast_recipients);
  const parsedSocial = Number(row.max_social_accounts);
  const parsedOrder = Number(row.sort_order);
  const dbStripeId =
    typeof row.stripe_price_id === 'string' && row.stripe_price_id.trim()
      ? row.stripe_price_id.trim()
      : null;

  return {
    id: tier,
    name: row.name?.trim() || fallback.name,
    description: row.description ?? fallback.description,
    currency: (row.currency?.trim() || fallback.currency).toUpperCase(),
    monthlyPrice:
      Number.isFinite(parsedPrice) && parsedPrice >= 0
        ? parsedPrice
        : fallback.monthlyPrice,
    seatLimit:
      Number.isFinite(parsedSeats) && parsedSeats >= 1
        ? Math.floor(parsedSeats)
        : fallback.seatLimit,
    monthlyAiTokens:
      Number.isFinite(parsedTokens) && parsedTokens >= 0
        ? Math.floor(parsedTokens)
        : fallback.monthlyAiTokens,
    maxBroadcastRecipients:
      Number.isFinite(parsedBroadcasts) && parsedBroadcasts >= 0
        ? Math.floor(parsedBroadcasts)
        : fallback.maxBroadcastRecipients,
    maxSocialAccounts:
      Number.isFinite(parsedSocial) && parsedSocial >= 0
        ? Math.floor(parsedSocial)
        : fallback.maxSocialAccounts,
    features: normalizeFeatures(tier, row.features),
    isPopular:
      typeof row.is_popular === 'boolean' ? row.is_popular : fallback.isPopular,
    isVisible:
      typeof row.is_visible === 'boolean' ? row.is_visible : fallback.isVisible,
    sortOrder: Number.isFinite(parsedOrder) ? parsedOrder : fallback.sortOrder,
    stripePriceId: dbStripeId ?? fallback.stripePriceId,
    updatedAt: row.updated_at ?? null,
  };
}

/**
 * Load live plan definitions and signup trial defaults from Postgres
 * (`plan_configs` + `platform_settings`), with a 5s TTL cache.
 * Falls back cleanly to static `PLANS` defaults if DB/env isn't available.
 */
export async function loadPlanCatalog(options?: {
  bypassCache?: boolean;
}): Promise<LiveBillingCatalog> {
  const now = Date.now();
  if (!options?.bypassCache && cachedCatalog && cachedCatalog.expiresAt > now) {
    return cachedCatalog.value;
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return buildFallbackCatalog();
  }

  try {
    const admin = getSuperAdminClient();
    const [plansRes, settingsRes] = await Promise.all([
      admin
        .from('plan_configs')
        .select(
          'id, name, description, currency, monthly_price, seat_limit, monthly_ai_tokens, max_broadcast_recipients, max_social_accounts, features, stripe_price_id, is_popular, is_visible, sort_order, updated_at'
        )
        .order('sort_order', { ascending: true }),
      admin
        .from('platform_settings')
        .select(
          'default_trial_days, default_trial_plan_tier, trial_expiry_mode, updated_at'
        )
        .eq('id', 'default')
        .maybeSingle(),
    ]);

    if (plansRes.error && settingsRes.error) {
      return cachedCatalog?.value ?? buildFallbackCatalog();
    }

    const rowMap = new Map<PlanTier, PlanConfigRow>();
    for (const row of (plansRes.data ?? []) as PlanConfigRow[]) {
      if (isPlanTier(row.id)) {
        rowMap.set(row.id, row);
      }
    }

    const settingsRow = settingsRes.data as {
      default_trial_days?: number | null;
      default_trial_plan_tier?: string | null;
      trial_expiry_mode?: string | null;
      updated_at?: string | null;
    } | null;

    const rawDays = Number(settingsRow?.default_trial_days);
    const defaultTrialDays =
      Number.isFinite(rawDays) && rawDays >= 0 && rawDays <= 365
        ? Math.floor(rawDays)
        : DEFAULT_TRIAL_CONFIG.defaultTrialDays;

    const defaultTrialPlanTier = isPlanTier(
      settingsRow?.default_trial_plan_tier
    )
      ? settingsRow.default_trial_plan_tier
      : DEFAULT_TRIAL_CONFIG.defaultTrialPlanTier;

    const trialExpiryMode: TrialExpiryMode =
      settingsRow?.trial_expiry_mode === 'none' ? 'none' : 'days';

    const value: LiveBillingCatalog = {
      plans: {
        starter: mergePlanRow('starter', rowMap.get('starter')),
        growth: mergePlanRow('growth', rowMap.get('growth')),
        pro: mergePlanRow('pro', rowMap.get('pro')),
      },
      trial: {
        defaultTrialDays,
        defaultTrialPlanTier,
        trialExpiryMode,
      },
      fetchedAt: settingsRow?.updated_at ?? new Date(now).toISOString(),
    };

    cachedCatalog = { value, expiresAt: now + CACHE_TTL_MS };
    return value;
  } catch {
    return cachedCatalog?.value ?? buildFallbackCatalog();
  }
}

export async function getLivePlanDefinition(
  tier: string | null | undefined
): Promise<LivePlanDefinition> {
  const catalog = await loadPlanCatalog();
  return catalog.plans[resolvePlanTier(tier)];
}

export async function hasLivePlanFeature(
  tier: string | null | undefined,
  feature: PlanFeature
): Promise<boolean> {
  const plan = await getLivePlanDefinition(tier);
  return plan.features[feature];
}

export function minimumLivePlanForFeature(
  feature: PlanFeature,
  plans: Record<PlanTier, LivePlanDefinition>
): PlanTier {
  for (const tier of PLAN_TIERS) {
    if (plans[tier].features[feature]) {
      return tier;
    }
  }
  return 'pro';
}

export async function requireLiveFeature(
  account: AccountEntitlementSubject | null | undefined,
  feature: PlanFeature,
  nowMs = Date.now()
): Promise<void> {
  requireActiveSubscription(account, nowMs);
  const catalog = await loadPlanCatalog();
  const tier = resolvePlanTier(account?.plan_tier);
  if (!catalog.plans[tier].features[feature]) {
    const requiredPlan = minimumLivePlanForFeature(feature, catalog.plans);
    throw new PlanGateError(
      `This feature requires the ${catalog.plans[requiredPlan].name} plan or higher.`,
      {
        status: 403,
        code: 'plan_upgrade_required',
        feature,
        requiredPlan,
      }
    );
  }
}

export async function getLiveStripePriceIdForTier(
  tier: PlanTier
): Promise<string | null> {
  const catalog = await loadPlanCatalog();
  return catalog.plans[tier].stripePriceId ?? getStripePriceIdForTier(tier);
}

export async function resolveLivePlanTierFromPriceId(
  priceId: string | null | undefined
): Promise<PlanTier | null> {
  if (!priceId) return null;
  const trimmed = priceId.trim();
  const catalog = await loadPlanCatalog();
  for (const tier of PLAN_TIERS) {
    const configured = catalog.plans[tier].stripePriceId;
    if (configured && configured === trimmed) {
      return tier;
    }
  }
  for (const tier of PLAN_TIERS) {
    const envPrice = getStripePriceIdForTier(tier);
    if (envPrice && envPrice === trimmed) {
      return tier;
    }
  }
  return null;
}

export function toPublicPlanCatalog(
  catalog: LiveBillingCatalog
): PublicBillingCatalog {
  const strip = (p: LivePlanDefinition): PublicPlanDefinition => {
    const { stripePriceId: _omit, ...rest } = p;
    void _omit;
    return rest;
  };
  const publicPlans: Record<PlanTier, PublicPlanDefinition> = {
    starter: strip(catalog.plans.starter),
    growth: strip(catalog.plans.growth),
    pro: strip(catalog.plans.pro),
  };
  const orderedPlans = PLAN_TIERS.map((t) => publicPlans[t]).sort(
    (a, b) => a.sortOrder - b.sortOrder
  );
  return {
    plans: publicPlans,
    orderedPlans,
    trial: catalog.trial,
    fetchedAt: catalog.fetchedAt,
  };
}
