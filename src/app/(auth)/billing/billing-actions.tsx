'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  PLAN_TIERS,
  PLANS,
  resolvePlanTier,
  type PlanTier,
} from '@/lib/billing/plans';

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${Math.round(n / 1_000_000)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
}

export default function BillingActions({
  status,
  planTier,
  hasStripeCustomer = false,
}: {
  status: string;
  planTier: string;
  hasStripeCustomer?: boolean;
}) {
  const t = useTranslations('BillingPage');
  const [selectedTier, setSelectedTier] = useState<PlanTier>(() =>
    resolvePlanTier(planTier)
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePortal = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/billing/portal', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('portalError'));
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setLoading(false);
    }
  };

  const handleCheckout = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan_tier: selectedTier }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('checkoutError'));
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setLoading(false);
    }
  };

  const tierLabel = (tier: PlanTier) =>
    tier === 'starter'
      ? t('tierStarter')
      : tier === 'growth'
        ? t('tierGrowth')
        : t('tierPro');

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          {error}
        </div>
      )}

      {status === 'past_due' ? (
        <Button
          onClick={handlePortal}
          disabled={loading}
          className="bg-primary text-primary-foreground hover:bg-primary/90 h-10 w-full"
        >
          {loading ? t('redirecting') : t('reactivateCta')}
        </Button>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="space-y-2">
            <p className="text-muted-foreground text-xs font-medium">
              {t('selectPlanLabel')}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {PLAN_TIERS.map((tier) => {
                const plan = PLANS[tier];
                const active = selectedTier === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setSelectedTier(tier)}
                    disabled={loading}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      active
                        ? 'border-primary bg-primary/10'
                        : 'border-border bg-muted/40 hover:bg-muted'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-foreground text-sm font-semibold">
                        {tierLabel(tier)}
                      </span>
                      {active && <Check className="text-primary size-3.5" />}
                    </div>
                    <p className="text-muted-foreground mt-1 text-[11px]">
                      {t('seatsSummary', {
                        count: plan.seatLimit,
                        tokens: formatTokens(plan.monthlyAiTokens),
                      })}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <Button
            onClick={handleCheckout}
            disabled={loading}
            className="bg-primary text-primary-foreground hover:bg-primary/90 h-10 w-full"
          >
            {loading
              ? t('redirecting')
              : status === 'canceled'
                ? t('reactivateCta')
                : t('subscribeCta', { plan: tierLabel(selectedTier) })}
          </Button>

          {hasStripeCustomer && (
            <Button
              onClick={handlePortal}
              disabled={loading}
              variant="outline"
              className="h-10 w-full"
            >
              {t('manageExisting')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
