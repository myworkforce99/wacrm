'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/use-auth';
import { createClient } from '@/lib/supabase/client';
import {
  getPlanDefinition,
  isSubscriptionBlocked,
  PLAN_TIERS,
  resolvePlanTier,
  type PlanTier,
} from '@/lib/billing/entitlements';
import { formatPlanPrice, isPlanTier } from '@/lib/billing/plans';
import { usePlanCatalog } from '@/hooks/use-plan-catalog';
import { SpotIllustration } from '@/components/visuals';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

function formatTokenCount(count: number): string {
  if (count >= 1_000_000) {
    const millions = count / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
  }
  if (count >= 1_000) {
    return `${Math.round(count / 1_000)}K`;
  }
  return count.toLocaleString();
}

export function BillingTab() {
  const t = useTranslations('Settings.billingTab');
  const { plans, orderedPlans } = usePlanCatalog();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isOwner, accountId, profileLoading } = useAuth();

  const billingParam = searchParams.get('billing');
  const portalReturnParam = searchParams.get('portal_return');
  const sessionIdParam = searchParams.get('session_id');
  const rawPlanParam = searchParams.get('plan');
  const highlightedPlan = isPlanTier(rawPlanParam) ? rawPlanParam : null;
  const syncTriggeredRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [checkoutSuccessBanner, setCheckoutSuccessBanner] = useState(false);
  const [actionTier, setActionTier] = useState<string | null>(null);
  const [data, setData] = useState<{
    subscription_status: string;
    plan_tier: PlanTier;
    current_period_end: string | null;
    seat_limit: number;
    seat_usage: number;
    has_stripe_subscription: boolean;
    ai_tokens_used: number;
    ai_tokens_limit_override: number | null;
  } | null>(null);

  useEffect(() => {
    if (profileLoading) return;
    if (!accountId) {
      const timer = setTimeout(() => {
        setLoading(false);
      }, 0);
      return () => clearTimeout(timer);
    }

    // Create the Supabase client inside the effect so it is not a reactive
    // dependency. createClient() returns a new object reference on every
    // call — including it in deps causes an infinite re-fetch loop.
    const supabase = createClient();
    let cancelled = false;

    async function loadData() {
      setLoading(true);
      try {
        if (
          (billingParam === 'success' || portalReturnParam === '1') &&
          isOwner &&
          !syncTriggeredRef.current
        ) {
          syncTriggeredRef.current = true;
          try {
            const syncRes = await fetch('/api/billing/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(
                sessionIdParam ? { session_id: sessionIdParam } : {}
              ),
            });
            if (syncRes.ok && !cancelled) {
              if (billingParam === 'success') {
                setCheckoutSuccessBanner(true);
                toast.success(t('checkoutSyncSuccess'));
              } else {
                toast.success(t('portalReturnRefreshed'));
              }
            }
          } catch {
            // Fall through to DB read; webhook may already have updated accounts.
          } finally {
            if (!cancelled) {
              const nextParams = new URLSearchParams(searchParams.toString());
              nextParams.delete('billing');
              nextParams.delete('portal_return');
              nextParams.delete('session_id');
              const qs = nextParams.toString();
              router.replace(qs ? `/settings?${qs}` : '/settings?tab=billing', {
                scroll: false,
              });
            }
          }
        }

        const now = new Date();
        const monthStart = new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
        ).toISOString();

        const [accountRes, profilesRes, aiUsageRes] = await Promise.all([
          supabase
            .from('accounts')
            .select(
              'subscription_status, plan_tier, current_period_end, seat_limit, stripe_subscription_id, ai_monthly_token_limit'
            )
            .eq('id', accountId)
            .single(),
          supabase
            .from('profiles')
            .select('*', { count: 'exact', head: true })
            .eq('account_id', accountId),
          supabase
            .from('ai_usage_log')
            .select('total_tokens')
            .eq('account_id', accountId)
            .gte('created_at', monthStart),
        ]);

        if (accountRes.error) throw accountRes.error;
        if (profilesRes.error) throw profilesRes.error;

        const planTier = resolvePlanTier(accountRes.data.plan_tier);
        const aiTokensUsed = (aiUsageRes.data ?? []).reduce(
          (sum, row) =>
            sum + (typeof row.total_tokens === 'number' ? row.total_tokens : 0),
          0
        );
        const aiTokensLimitOverride =
          typeof accountRes.data.ai_monthly_token_limit === 'number' &&
          Number.isFinite(accountRes.data.ai_monthly_token_limit)
            ? accountRes.data.ai_monthly_token_limit
            : null;

        if (!cancelled) {
          setData({
            subscription_status: accountRes.data.subscription_status,
            plan_tier: planTier,
            current_period_end: accountRes.data.current_period_end,
            seat_limit:
              accountRes.data.seat_limit ??
              getPlanDefinition(planTier).seatLimit,
            seat_usage: profilesRes.count || 0,
            has_stripe_subscription: Boolean(
              accountRes.data.stripe_subscription_id
            ),
            ai_tokens_used: aiTokensUsed,
            ai_tokens_limit_override: aiTokensLimitOverride,
          });
        }
      } catch (err: unknown) {
        console.error('Failed to load billing info:', err);
        if (!cancelled) {
          toast.error(t('loadFailed'));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    const timer = setTimeout(() => {
      void loadData();
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    accountId,
    profileLoading,
    isOwner,
    billingParam,
    portalReturnParam,
    sessionIdParam,
    searchParams,
    router,
    t,
  ]);

  if (profileLoading) {
    return (
      <div className="flex h-40 items-center justify-center">
        <Loader2 className="text-primary size-6 animate-spin" />
      </div>
    );
  }

  if (!isOwner) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <SpotIllustration
          variant="access-restricted"
          className="mb-4 h-12 w-12 md:h-14 md:w-14"
        />
        <h2 className="mb-2 text-xl font-semibold">
          {t('accessRestrictedTitle')}
        </h2>
        <p className="text-muted-foreground">{t('accessRestrictedDesc')}</p>
      </div>
    );
  }

  if (loading || !data) {
    return (
      <div className="flex h-40 items-center justify-center">
        <Loader2 className="text-primary size-6 animate-spin" />
      </div>
    );
  }

  const handlePortal = async () => {
    setActionTier('portal');
    try {
      const res = await fetch('/api/billing/portal', { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || t('actionError'));
      window.location.href = body.url;
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('actionError'));
      setActionTier(null);
    }
  };

  const handleCheckout = async (tier: PlanTier) => {
    setActionTier(tier);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan_tier: tier }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || t('actionError'));
      window.location.href = body.url;
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('actionError'));
      setActionTier(null);
    }
  };

  const trialExpired =
    data.subscription_status === 'trialing' &&
    isSubscriptionBlocked(data.subscription_status, data.current_period_end);

  const statusKey = trialExpired
    ? 'trialExpired'
    : data.subscription_status === 'past_due'
      ? 'pastDue'
      : (data.subscription_status as
          'active' | 'trialing' | 'canceled' | 'paused');

  const statusColors: Record<string, string> = {
    active: 'bg-emerald-500/10 text-emerald-500',
    trialing: 'bg-blue-500/10 text-blue-500',
    trialExpired: 'bg-red-500/10 text-red-500',
    pastDue: 'bg-red-500/10 text-red-500',
    canceled: 'bg-muted text-muted-foreground',
    paused: 'bg-amber-500/10 text-amber-500',
  };

  const formatBillingDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

  const renewalText = data.current_period_end
    ? trialExpired
      ? t('trialExpiredOn', {
          date: formatBillingDate(data.current_period_end),
        })
      : data.subscription_status === 'trialing'
        ? t('trialEndsOn', {
            date: formatBillingDate(data.current_period_end),
          })
        : t('renewsOn', {
            date: formatBillingDate(data.current_period_end),
          })
    : t('noActiveRenewal');

  const seatPct =
    data.seat_limit > 0
      ? Math.min(100, (data.seat_usage / data.seat_limit) * 100)
      : 100;
  const seatLimitReached = data.seat_usage >= data.seat_limit;

  const effectiveAiTokensLimit =
    data.ai_tokens_limit_override ?? plans[data.plan_tier].monthlyAiTokens;

  const aiPct =
    effectiveAiTokensLimit > 0
      ? Math.min(100, (data.ai_tokens_used / effectiveAiTokensLimit) * 100)
      : 100;
  const aiLimitReached =
    effectiveAiTokensLimit > 0 && data.ai_tokens_used >= effectiveAiTokensLimit;

  const currentTierIndex = PLAN_TIERS.indexOf(data.plan_tier);
  const actionBusy = actionTier !== null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-medium">{t('title')}</h2>
        <p className="text-muted-foreground text-sm">{t('description')}</p>
      </div>

      {checkoutSuccessBanner && (
        <div className="flex items-center gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-500">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{t('checkoutSyncSuccess')}</span>
        </div>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <span>
                  {plans[data.plan_tier]?.name ||
                    t(`tierNames.${data.plan_tier}`)}{' '}
                  {t('planSuffix')}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusColors[statusKey] || statusColors.canceled}`}
                >
                  {t(`statusLabels.${statusKey}`)}
                </span>
              </CardTitle>
              <CardDescription className="mt-1">{renewalText}</CardDescription>
            </div>
            {data.has_stripe_subscription && (
              <Button
                onClick={handlePortal}
                variant="outline"
                disabled={actionBusy}
              >
                {actionTier === 'portal' ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : null}
                {t('managePlan')}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="border-border border-t pt-4">
            <h3 className="mb-2 text-sm font-medium">{t('seatUsage')}</h3>
            <div className="flex items-center gap-4">
              <div className="bg-muted h-2 flex-1 overflow-hidden rounded-full">
                <div
                  className={`h-full transition-all ${seatLimitReached ? 'bg-amber-500' : 'bg-primary'}`}
                  style={{ width: `${seatPct}%` }}
                />
              </div>
              <span className="text-muted-foreground text-sm whitespace-nowrap">
                {t('seatsUsed', {
                  usage: data.seat_usage,
                  limit: data.seat_limit,
                })}
              </span>
            </div>
            {seatLimitReached && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-500">
                <AlertTriangle className="size-3.5 shrink-0" />
                {t('seatLimitWarning')}
              </p>
            )}
          </div>

          <div className="border-border border-t pt-4">
            <h3 className="mb-2 text-sm font-medium">{t('aiUsage')}</h3>
            <div className="flex items-center gap-4">
              <div className="bg-muted h-2 flex-1 overflow-hidden rounded-full">
                <div
                  className={`h-full transition-all ${aiLimitReached ? 'bg-amber-500' : 'bg-primary'}`}
                  style={{ width: `${aiPct}%` }}
                />
              </div>
              <span className="text-muted-foreground text-sm whitespace-nowrap">
                {t('aiTokensUsed', {
                  used: formatTokenCount(data.ai_tokens_used),
                  limit: formatTokenCount(effectiveAiTokensLimit),
                })}
              </span>
            </div>
            {aiLimitReached && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-500">
                <AlertTriangle className="size-3.5 shrink-0" />
                {t('aiLimitWarning')}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <div>
          <h3 className="text-base font-medium">{t('comparePlansTitle')}</h3>
          <p className="text-muted-foreground text-sm">
            {t('comparePlansDesc')}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {orderedPlans
            .filter((p) => p.isVisible || data.plan_tier === p.id)
            .map((plan) => {
              const tier = plan.id;
              const idx = PLAN_TIERS.indexOf(tier);
              const isCurrent =
                data.plan_tier === tier &&
                !trialExpired &&
                data.subscription_status !== 'canceled';
              const isUpgrade = idx > currentTierIndex;
              const usePortalToSwitch =
                data.has_stripe_subscription &&
                data.subscription_status === 'active';

              const tierName = plan.name || t(`tierNames.${tier}`);

              const featureRows = [
                {
                  included: true,
                  label: t('seatsLabel', { count: plan.seatLimit }),
                },
                {
                  included: true,
                  label: t('aiAllowanceLabel', {
                    tokens: formatTokenCount(plan.monthlyAiTokens),
                  }),
                },
                {
                  included: plan.features.broadcasts,
                  label: plan.features.broadcasts
                    ? t('broadcastIncluded', {
                        count: plan.maxBroadcastRecipients,
                      })
                    : t('broadcastExcluded'),
                },
                {
                  included: plan.features.social_media,
                  label: plan.features.social_media
                    ? t('socialIncluded', { count: plan.maxSocialAccounts })
                    : t('socialExcluded'),
                },
                {
                  included: plan.features.ai_drafts,
                  label: t('featureAiDrafts'),
                },
                {
                  included: plan.features.ai_auto_reply,
                  label: t('featureAutoReply'),
                },
                {
                  included: plan.features.flows,
                  label: t('featureFlows'),
                },
                {
                  included: plan.features.api_access,
                  label: t('featureApiAccess'),
                },
              ];

              return (
                <Card
                  key={tier}
                  className={`flex flex-col ${
                    isCurrent || highlightedPlan === tier
                      ? 'border-primary ring-primary/20 ring-1'
                      : ''
                  }`}
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="flex items-center gap-2 text-base">
                        {plan.isPopular && (
                          <Sparkles className="text-primary size-4" />
                        )}
                        {tierName}
                      </CardTitle>
                      {isCurrent && (
                        <Badge variant="secondary">
                          {t('currentPlanBadge')}
                        </Badge>
                      )}
                    </div>
                    <p className="text-foreground text-lg font-semibold">
                      {formatPlanPrice(plan.monthlyPriceUsd, plan.currency)}
                      <span className="text-muted-foreground text-xs font-normal">
                        /mo
                      </span>
                    </p>
                    <CardDescription className="text-xs">
                      {plan.description || t(`tierDescriptions.${tier}`)}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="flex flex-1 flex-col justify-between gap-4">
                    <ul className="space-y-2 text-xs">
                      {featureRows.map((item, i) => (
                        <li key={i} className="flex items-start gap-2">
                          {item.included ? (
                            <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-500" />
                          ) : (
                            <X className="text-muted-foreground/50 mt-0.5 size-3.5 shrink-0" />
                          )}
                          <span
                            className={
                              item.included
                                ? 'text-foreground'
                                : 'text-muted-foreground/70 line-through'
                            }
                          >
                            {item.label}
                          </span>
                        </li>
                      ))}
                    </ul>

                    {isCurrent ? (
                      <Button variant="outline" disabled className="w-full">
                        {t('currentPlanBtn')}
                      </Button>
                    ) : usePortalToSwitch ? (
                      <Button
                        variant={isUpgrade ? 'default' : 'outline'}
                        onClick={handlePortal}
                        disabled={actionBusy}
                        className="w-full"
                      >
                        {actionTier === 'portal' && (
                          <Loader2 className="mr-2 size-4 animate-spin" />
                        )}
                        {t('switchInPortal')}
                      </Button>
                    ) : (
                      <Button
                        variant={
                          isUpgrade || tier === 'growth' ? 'default' : 'outline'
                        }
                        onClick={() => handleCheckout(tier)}
                        disabled={actionBusy}
                        className="w-full"
                      >
                        {actionTier === tier && (
                          <Loader2 className="mr-2 size-4 animate-spin" />
                        )}
                        {data.subscription_status === 'canceled'
                          ? t('reactivatePlan', { plan: tierName })
                          : isUpgrade
                            ? t('upgradeTo', { plan: tierName })
                            : t('choosePlan', { plan: tierName })}
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
        </div>
      </div>
    </div>
  );
}
