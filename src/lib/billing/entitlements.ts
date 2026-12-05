// ============================================================
// Plan-tier entitlement predicates.
//
// Centralizes feature gating for Starter / Growth / Pro plans so both
// API routes and UI components enforce the same rules.
// ============================================================

export type PlanTier = 'starter' | 'growth' | 'pro';

/**
 * Public REST API & Developer API keys are gated to the Pro plan.
 */
export function hasApiAccess(planTier: string | null | undefined): boolean {
  return planTier === 'pro';
}
