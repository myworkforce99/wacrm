'use client';

import { useEffect, useState } from 'react';
import {
  PLANS,
  PLAN_TIERS,
  type PlanTier,
  type PublicBillingCatalog,
  type PublicPlanDefinition,
  type TrialDefaultsConfig,
} from '@/lib/billing/plans';

function buildStaticInitialCatalog(): PublicBillingCatalog {
  const defaults: Record<PlanTier, PublicPlanDefinition> = {
    starter: {
      ...PLANS.starter,
      description: 'Essential WhatsApp inbox and AI drafts for small teams.',
      currency: 'INR',
      isPopular: false,
      isVisible: true,
      sortOrder: 1,
      updatedAt: null,
    },
    growth: {
      ...PLANS.growth,
      description:
        'Automated WhatsApp flows, broadcasts, AI auto-reply, and social publishing.',
      currency: 'INR',
      isPopular: true,
      isVisible: true,
      sortOrder: 2,
      updatedAt: null,
    },
    pro: {
      ...PLANS.pro,
      description:
        'Full platform scale with API access, higher limits, and priority operations.',
      currency: 'INR',
      isPopular: false,
      isVisible: true,
      sortOrder: 3,
      updatedAt: null,
    },
  };
  return {
    plans: defaults,
    orderedPlans: PLAN_TIERS.map((t) => defaults[t]),
    trial: {
      defaultTrialDays: 14,
      defaultTrialPlanTier: 'starter',
      trialExpiryMode: 'days',
    },
    fetchedAt: null,
  };
}

let clientCatalogCache: PublicBillingCatalog | null = null;

/**
 * Hydrates live plan definitions & trial defaults from `GET /api/platform/plans`,
 * initialized synchronously with static `PLANS` defaults to prevent layout shift.
 */
export function usePlanCatalog() {
  const [catalog, setCatalog] = useState<PublicBillingCatalog>(
    () => clientCatalogCache ?? buildStaticInitialCatalog()
  );
  const [loaded, setLoaded] = useState(() => clientCatalogCache !== null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch('/api/platform/plans');
          if (!res.ok) return;
          const data = (await res.json()) as PublicBillingCatalog;
          if (!data?.plans) return;
          clientCatalogCache = data;
          if (active) {
            setCatalog(data);
            setLoaded(true);
          }
        } catch {
          // Keep static fallback cleanly on offline/transient failures.
        }
      })();
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  return {
    plans: catalog.plans,
    orderedPlans: catalog.orderedPlans,
    trial: catalog.trial as TrialDefaultsConfig,
    loaded,
  };
}
