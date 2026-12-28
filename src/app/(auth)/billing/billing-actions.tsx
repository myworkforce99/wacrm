'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Check, Lock, LogOut } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import {
  formatPlanPrice,
  resolvePlanTier,
  type PlanTier,
  type PublicBillingCatalog,
} from '@/lib/billing/plans';
import { usePlanCatalog } from '@/hooks/use-plan-catalog';

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${Math.round(n / 1_000_000)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
}

export default function BillingActions({
  status,
  planTier,
  isOwner = true,
  hasStripeCustomer = false,
  catalog: initialCatalog,
}: {
  status: string;
  planTier: string;
  isOwner?: boolean;
  hasStripeCustomer?: boolean;
  catalog?: PublicBillingCatalog;
}) {
  const t = useTranslations('BillingPage');
  const router = useRouter();
  const liveCatalog = usePlanCatalog();
  const plans = initialCatalog?.plans ?? liveCatalog.plans;
  const orderedPlans = (
    initialCatalog?.orderedPlans ?? liveCatalog.orderedPlans
  ).filter((p) => p.isVisible || p.id === resolvePlanTier(planTier));
  const [selectedTier, setSelectedTier] = useState<PlanTier>(() =>
    resolvePlanTier(planTier)
  );
  const [loading, setLoading] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } finally {
      router.push('/login');
      router.refresh();
    }
  };

  const handlePortal = async () => {
    if (!isOwner) return;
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
    if (!isOwner) return;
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

  const tierLabel = (tier: PlanTier) => {
    const liveName = plans[tier]?.name?.trim();
    if (liveName) return liveName;
    return tier === 'starter'
      ? t('tierStarter')
      : tier === 'growth'
        ? t('tierGrowth')
        : t('tierPro');
  };

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {!isOwner ? (
        <div className="border-border bg-muted/40 flex flex-col items-center gap-2 rounded-lg border p-4 text-center">
          <Lock className="text-muted-foreground size-5" />
          <p className="text-foreground text-sm font-medium">
            {t('ownerOnlyTitle')}
          </p>
          <p className="text-muted-foreground text-xs">{t('ownerOnlyDesc')}</p>
        </div>
      ) : status === 'past_due' ? (
        <Button
          onClick={handlePortal}
          disabled={loading || signingOut}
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
              {orderedPlans.map((plan) => {
                const tier = plan.id;
                const active = selectedTier === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setSelectedTier(tier)}
                    disabled={loading || signingOut}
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
                    <p className="text-foreground mt-0.5 text-xs font-medium">
                      {formatPlanPrice(plan.monthlyPriceUsd, plan.currency)}/mo
                    </p>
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
            disabled={loading || signingOut}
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
              disabled={loading || signingOut}
              variant="outline"
              className="h-10 w-full"
            >
              {t('manageExisting')}
            </Button>
          )}
        </div>
      )}

      <Button
        type="button"
        variant="ghost"
        onClick={handleSignOut}
        disabled={loading || signingOut}
        className="text-muted-foreground hover:text-foreground h-9 w-full gap-2"
      >
        <LogOut className="size-4" />
        {signingOut ? t('signingOut') : t('signOut')}
      </Button>
    </div>
  );
}
