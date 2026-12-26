// ============================================================
// Plan-tier entitlement predicates & server-side gates.
//
// Centralizes feature gating and active-subscription enforcement for
// Starter / Growth / Pro plans so both API routes and UI components
// enforce the exact same rules.
// ============================================================

import {
  getPlanDefinition,
  hasPlanFeature,
  minimumPlanForFeature,
  PLAN_TIERS,
  PLANS,
  resolvePlanTier,
  type PlanFeature,
  type PlanTier,
} from './plans';
import { isSubscriptionBlocked } from './sub-cookie';

export type { PlanFeature, PlanTier };
export {
  getPlanDefinition,
  hasPlanFeature,
  isSubscriptionBlocked,
  minimumPlanForFeature,
  PLAN_TIERS,
  PLANS,
  resolvePlanTier,
};

export type PlanGateErrorCode =
  | 'subscription_inactive'
  | 'trial_expired'
  | 'plan_upgrade_required'
  | 'quota_exceeded';

export class PlanGateError extends Error {
  readonly status: 402 | 403;
  readonly code: PlanGateErrorCode;
  readonly feature?: PlanFeature;
  readonly requiredPlan?: PlanTier;

  constructor(
    message: string,
    opts: {
      status: 402 | 403;
      code: PlanGateErrorCode;
      feature?: PlanFeature;
      requiredPlan?: PlanTier;
    }
  ) {
    super(message);
    this.name = 'PlanGateError';
    this.status = opts.status;
    this.code = opts.code;
    this.feature = opts.feature;
    this.requiredPlan = opts.requiredPlan;
  }
}

export interface AccountEntitlementSubject {
  subscription_status?: string | null;
  current_period_end?: string | null;
  plan_tier?: string | null;
}

/**
 * Public REST API & Developer API keys are gated to the Pro plan.
 */
export function hasApiAccess(planTier: string | null | undefined): boolean {
  return hasPlanFeature(planTier, 'api_access');
}

/**
 * Assert that the workspace subscription is active (or within an unexpired
 * trial). Throws `PlanGateError` (402) when expired or inactive.
 */
export function requireActiveSubscription(
  account: AccountEntitlementSubject | null | undefined,
  nowMs = Date.now()
): void {
  if (!account) return;

  if (
    isSubscriptionBlocked(
      account.subscription_status,
      account.current_period_end,
      nowMs
    )
  ) {
    if (account.subscription_status === 'trialing') {
      throw new PlanGateError(
        'Your free trial has ended. Please select a plan to continue.',
        { status: 402, code: 'trial_expired' }
      );
    }
    throw new PlanGateError(
      'An active subscription is required to use this feature.',
      { status: 402, code: 'subscription_inactive' }
    );
  }
}

export interface AccountSubscriptionRow {
  id?: string;
  subscription_status?: string | null;
  current_period_end?: string | null;
}

type QueryableAdminClient = {
  from?: (table: string) => unknown;
};

/**
 * Look up a single account's subscription state via an admin/SSR client.
 * Returns `null` when the client cannot query `accounts` or no row exists
 * so minimal unit-test mocks that omit `accounts` remain unaffected.
 */
export async function checkAccountSubscriptionBlocked(
  db: QueryableAdminClient | null | undefined,
  accountId: string,
  nowMs = Date.now()
): Promise<{ blocked: boolean; subscriptionStatus: string | null } | null> {
  if (typeof db?.from !== 'function') return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const table = (db as any).from('accounts');
  if (!table || typeof table.select !== 'function') return null;
  const query = table.select('subscription_status, current_period_end');
  if (!query || typeof query.eq !== 'function') return null;
  const eqRes = query.eq('id', accountId);
  if (!eqRes || typeof eqRes.maybeSingle !== 'function') return null;
  const res = await eqRes.maybeSingle();
  const acc = res?.data;
  if (!acc) return null;
  const subscriptionStatus =
    (acc.subscription_status as string | null | undefined) ?? null;
  const currentPeriodEnd =
    (acc.current_period_end as string | null | undefined) ?? null;
  return {
    blocked: isSubscriptionBlocked(subscriptionStatus, currentPeriodEnd, nowMs),
    subscriptionStatus,
  };
}

/**
 * Batch-resolve which account IDs from `accountIds` are currently blocked
 * (`paused`, `canceled`, `past_due`, or expired `trialing`).
 */
export async function getBlockedAccountIds(
  db: QueryableAdminClient | null | undefined,
  accountIds: string[],
  nowMs = Date.now()
): Promise<Set<string>> {
  const blocked = new Set<string>();
  const uniqueIds = Array.from(new Set(accountIds.filter(Boolean)));
  if (uniqueIds.length === 0 || typeof db?.from !== 'function') return blocked;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const table = (db as any).from('accounts');
  if (!table || typeof table.select !== 'function') return blocked;
  const query = table.select('id, subscription_status, current_period_end');
  if (!query || typeof query.in !== 'function') return blocked;
  const res = await query.in('id', uniqueIds);
  for (const acc of (res?.data ?? []) as AccountSubscriptionRow[]) {
    if (
      acc.id &&
      isSubscriptionBlocked(
        acc.subscription_status,
        acc.current_period_end,
        nowMs
      )
    ) {
      blocked.add(acc.id);
    }
  }
  return blocked;
}

/**
 * Assert that the workspace has an active subscription AND its plan tier
 * includes `feature`. Throws `PlanGateError` (402 if inactive/expired,
 * 403 if the plan tier lacks the feature).
 */
export function requireFeature(
  account: AccountEntitlementSubject | null | undefined,
  feature: PlanFeature,
  nowMs = Date.now()
): void {
  requireActiveSubscription(account, nowMs);

  const tier = resolvePlanTier(account?.plan_tier);
  if (!hasPlanFeature(tier, feature)) {
    const requiredPlan = minimumPlanForFeature(feature);
    throw new PlanGateError(
      `This feature requires the ${PLANS[requiredPlan].name} plan or higher.`,
      {
        status: 403,
        code: 'plan_upgrade_required',
        feature,
        requiredPlan,
      }
    );
  }
}
