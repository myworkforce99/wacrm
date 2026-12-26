import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildFallbackCatalog,
  computeTrialPeriodEnd,
  formatPlanPrice,
  invalidatePlanCatalogCache,
  loadPlanCatalog,
  minimumLivePlanForFeature,
  toPublicPlanCatalog,
} from './catalog';

describe('billing/catalog', () => {
  afterEach(() => {
    invalidatePlanCatalogCache();
    vi.unstubAllEnvs();
  });

  it('builds fallback catalog matching static PLANS defaults', () => {
    const fallback = buildFallbackCatalog();
    expect(fallback.trial).toEqual({
      defaultTrialDays: 14,
      defaultTrialPlanTier: 'starter',
      trialExpiryMode: 'days',
    });
    expect(fallback.plans.starter.seatLimit).toBe(3);
    expect(fallback.plans.growth.isPopular).toBe(true);
    expect(fallback.plans.pro.features.api_access).toBe(true);
  });

  it('fails open to fallback catalog when Supabase env vars are absent', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    const catalog = await loadPlanCatalog({ bypassCache: true });
    expect(catalog.plans.starter.currency).toBe('INR');
    expect(catalog.plans.starter.monthlyPriceUsd).toBe(2499);
    expect(catalog.trial.defaultTrialDays).toBe(14);
  });

  it('computes future trial expiry in days mode and immediate expiry when none or 0 days', () => {
    const nowMs = Date.parse('2026-06-01T12:00:00.000Z');
    expect(
      computeTrialPeriodEnd(
        {
          defaultTrialDays: 14,
          defaultTrialPlanTier: 'starter',
          trialExpiryMode: 'days',
        },
        nowMs
      )
    ).toBe('2026-06-15T12:00:00.000Z');

    expect(
      computeTrialPeriodEnd(
        {
          defaultTrialDays: 0,
          defaultTrialPlanTier: 'starter',
          trialExpiryMode: 'days',
        },
        nowMs
      )
    ).toBe('2026-06-01T11:59:59.000Z');

    expect(
      computeTrialPeriodEnd(
        {
          defaultTrialDays: 14,
          defaultTrialPlanTier: 'growth',
          trialExpiryMode: 'none',
        },
        nowMs
      )
    ).toBe('2026-06-01T11:59:59.000Z');
  });

  it('strips internal stripePriceId from public plan catalog output', () => {
    const catalog = buildFallbackCatalog();
    catalog.plans.growth.stripePriceId = 'price_secret_123';
    const pub = toPublicPlanCatalog(catalog);
    expect('stripePriceId' in pub.plans.growth).toBe(false);
    expect(pub.orderedPlans.map((p) => p.id)).toEqual([
      'starter',
      'growth',
      'pro',
    ]);
  });

  it('finds minimum plan tier dynamically for a feature', () => {
    const catalog = buildFallbackCatalog();
    catalog.plans.starter.features.broadcasts = true;
    expect(minimumLivePlanForFeature('broadcasts', catalog.plans)).toBe(
      'starter'
    );
    expect(minimumLivePlanForFeature('api_access', catalog.plans)).toBe('pro');
  });

  it('formats currency cleanly with Indian numbering default for INR and international options', () => {
    expect(formatPlanPrice(2499)).toBe('₹2,499');
    expect(formatPlanPrice(150000, 'INR')).toBe('₹1,50,000');
    expect(formatPlanPrice(49, 'USD', 'en-US')).toBe('$49');
    expect(formatPlanPrice(49.5, 'USD', 'en-US')).toBe('$49.50');
    expect(formatPlanPrice(0, 'INR', 'en-IN')).toBe('₹0');
  });
});
