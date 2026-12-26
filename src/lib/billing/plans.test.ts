import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getNextPlanTier,
  getPlanDefinition,
  hasPlanFeature,
  PLANS,
  resolvePlanTierFromPriceId,
} from './plans';
import {
  isSubscriptionBlocked,
  PlanGateError,
  requireActiveSubscription,
  requireFeature,
} from './entitlements';

describe('billing plan catalog & entitlements', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.STRIPE_STARTER_PRICE_ID = 'price_starter_123';
    process.env.STRIPE_GROWTH_PRICE_ID = 'price_growth_456';
    process.env.STRIPE_PRO_PRICE_ID = 'price_pro_789';
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('defines expected seat limits and allowances per tier', () => {
    expect(PLANS.starter.seatLimit).toBe(3);
    expect(PLANS.growth.seatLimit).toBe(10);
    expect(PLANS.pro.seatLimit).toBe(25);
    expect(getPlanDefinition('unknown').id).toBe('starter');
    expect(getNextPlanTier('starter')).toBe('growth');
    expect(getNextPlanTier('growth')).toBe('pro');
    expect(getNextPlanTier('pro')).toBeNull();
  });

  it('maps Stripe price IDs back to plan tiers', () => {
    expect(resolvePlanTierFromPriceId('price_starter_123')).toBe('starter');
    expect(resolvePlanTierFromPriceId('price_growth_456')).toBe('growth');
    expect(resolvePlanTierFromPriceId('price_pro_789')).toBe('pro');
    expect(resolvePlanTierFromPriceId('price_other')).toBeNull();
  });

  it('enforces feature flags across starter, growth, and pro', () => {
    expect(hasPlanFeature('starter', 'ai_drafts')).toBe(true);
    expect(hasPlanFeature('starter', 'ai_auto_reply')).toBe(false);
    expect(hasPlanFeature('starter', 'flows')).toBe(false);
    expect(hasPlanFeature('starter', 'broadcasts')).toBe(false);
    expect(hasPlanFeature('starter', 'social_media')).toBe(false);
    expect(hasPlanFeature('starter', 'api_access')).toBe(false);

    expect(hasPlanFeature('growth', 'ai_auto_reply')).toBe(true);
    expect(hasPlanFeature('growth', 'flows')).toBe(true);
    expect(hasPlanFeature('growth', 'broadcasts')).toBe(true);
    expect(hasPlanFeature('growth', 'social_media')).toBe(true);
    expect(hasPlanFeature('growth', 'api_access')).toBe(false);

    expect(hasPlanFeature('pro', 'api_access')).toBe(true);
  });

  it('detects blocked statuses including expired trials', () => {
    const now = Date.parse('2026-12-06T00:00:00Z');
    expect(isSubscriptionBlocked('active', null, now)).toBe(false);
    expect(isSubscriptionBlocked('trialing', '2026-12-10T00:00:00Z', now)).toBe(
      false
    );
    expect(isSubscriptionBlocked('trialing', '2026-12-01T00:00:00Z', now)).toBe(
      true
    );
    expect(isSubscriptionBlocked('canceled', null, now)).toBe(true);
    expect(isSubscriptionBlocked('past_due', null, now)).toBe(true);
    expect(isSubscriptionBlocked('paused', null, now)).toBe(true);
  });

  it('throws 402 PlanGateError on expired trials and inactive subscriptions', () => {
    const now = Date.parse('2026-12-06T00:00:00Z');
    expect(() =>
      requireActiveSubscription(
        {
          subscription_status: 'trialing',
          current_period_end: '2026-12-01T00:00:00Z',
          plan_tier: 'pro',
        },
        now
      )
    ).toThrow(PlanGateError);

    try {
      requireFeature(
        {
          subscription_status: 'trialing',
          current_period_end: '2026-12-01T00:00:00Z',
          plan_tier: 'pro',
        },
        'flows',
        now
      );
    } catch (err) {
      expect(err).toBeInstanceOf(PlanGateError);
      expect((err as PlanGateError).status).toBe(402);
      expect((err as PlanGateError).code).toBe('trial_expired');
    }
  });

  it('throws 403 plan_upgrade_required when plan lacks feature', () => {
    try {
      requireFeature(
        {
          subscription_status: 'active',
          plan_tier: 'starter',
        },
        'flows'
      );
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(PlanGateError);
      expect((err as PlanGateError).status).toBe(403);
      expect((err as PlanGateError).code).toBe('plan_upgrade_required');
      expect((err as PlanGateError).requiredPlan).toBe('growth');
    }
  });
});
