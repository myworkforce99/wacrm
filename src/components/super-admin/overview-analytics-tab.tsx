'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  AlertTriangle,
  Bot,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  DollarSign,
  Eye,
  IndianRupee,
  Loader2,
  MessageSquare,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { BarChart } from '@/components/tremor/bar-chart';
import { ErrorIllustration } from '@/components/visuals';
import { formatPlanPrice } from '@/lib/billing/plans';
import { formatDate } from '@/lib/date';
import type { AnalyticsResponse } from './types';

interface OverviewAnalyticsTabProps {
  analytics: AnalyticsResponse | null;
  loading: boolean;
  onRefresh: () => void;
  onOpenDrawer: (accountId: string) => void;
  onExtendTrial: (
    accountId: string,
    currentPeriodEnd: string | null
  ) => Promise<void>;
}

export function OverviewAnalyticsTab({
  analytics,
  loading,
  onRefresh,
  onOpenDrawer,
  onExtendTrial,
}: OverviewAnalyticsTabProps) {
  const t = useTranslations('SuperAdmin');
  const [aiStackMode, setAiStackMode] = useState<'provider' | 'mode'>(
    'provider'
  );
  const [extendingId, setExtendingId] = useState<string | null>(null);

  if (loading && !analytics) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="text-primary size-6 animate-spin" />
      </div>
    );
  }

  if (!analytics) {
    return (
      <Card>
        <CardContent className="text-muted-foreground flex flex-col items-center gap-3 py-12 text-center text-sm">
          <ErrorIllustration variant="generic-error" className="h-20 md:h-24" />
          <p>{t('loadFailed')}</p>
          <Button variant="outline" size="sm" onClick={onRefresh}>
            <RefreshCw className="mr-1.5 size-3.5" />
            {t('refresh')}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const { kpis } = analytics;
  const mrrCurrency = kpis.mrr_currency ?? 'INR';
  const MrrCurrencyIcon = mrrCurrency === 'INR' ? IndianRupee : DollarSign;
  const aiChartData = analytics.ai_daily.map((d) => ({
    ...d,
    label: formatDate(d.date, 'short'),
  }));
  const msgChartData = analytics.messages_daily.map((d) => ({
    ...d,
    label: formatDate(d.date, 'short'),
  }));

  const maxTierCount = Math.max(
    1,
    ...analytics.by_plan_tier.map((item) => item.count)
  );
  const maxStatusCount = Math.max(
    1,
    ...analytics.by_subscription_status.map((item) => item.count)
  );

  const handleExtend = async (
    accountId: string,
    currentPeriodEnd: string | null
  ) => {
    setExtendingId(accountId);
    try {
      await onExtendTrial(accountId, currentPeriodEnd);
    } finally {
      setExtendingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-foreground text-base font-semibold">
            {t('overviewTitle')}
          </h2>
          <p className="text-muted-foreground text-xs">{t('overviewDesc')}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onRefresh}
          disabled={loading}
        >
          <RefreshCw
            className={`mr-1.5 size-3.5 ${loading ? 'animate-spin' : ''}`}
          />
          {t('refresh')}
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Building2 className="size-3.5" />
              {t('kpiTotalWorkspaces')}
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {kpis.total_workspaces.toLocaleString()}
            </CardTitle>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <CheckCircle2 className="size-3.5 text-emerald-500" />
              {t('kpiActivePaying')}
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {kpis.active_paying.toLocaleString()}
            </CardTitle>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Clock className="size-3.5 text-blue-500" />
              {t('kpiTrialing')}
            </CardDescription>
            <CardTitle className="flex items-baseline gap-2 text-2xl tabular-nums">
              <span>{kpis.trialing.toLocaleString()}</span>
              {kpis.trials_expiring_soon > 0 && (
                <Badge variant="destructive" className="text-[10px]">
                  {t('kpiExpiringSoon', { count: kpis.trials_expiring_soon })}
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <AlertTriangle className="size-3.5 text-amber-500" />
              {t('kpiAtRisk')}
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {kpis.past_due_or_paused.toLocaleString()}
            </CardTitle>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <MrrCurrencyIcon className="text-primary size-3.5" />
              {t('kpiEstimatedMrr')}
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatPlanPrice(kpis.estimated_mrr_usd, mrrCurrency)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Primary Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-2">
            <div>
              <CardTitle className="flex items-center gap-1.5 text-sm">
                <Bot className="text-primary size-4" />
                {t('chartAiDailyTitle', { days: analytics.ai_window_days })}
              </CardTitle>
              <CardDescription className="text-xs">
                {t('chartAiDailyDesc', {
                  tokens: kpis.ai_tokens_window.toLocaleString(),
                  calls: kpis.ai_calls_window.toLocaleString(),
                })}
              </CardDescription>
            </div>
            <div className="bg-muted inline-flex rounded-lg p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setAiStackMode('provider')}
                className={`rounded-md px-2 py-1 font-medium transition-colors ${
                  aiStackMode === 'provider'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t('byProvider')}
              </button>
              <button
                type="button"
                onClick={() => setAiStackMode('mode')}
                className={`rounded-md px-2 py-1 font-medium transition-colors ${
                  aiStackMode === 'mode'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t('byMode')}
              </button>
            </div>
          </CardHeader>
          <CardContent>
            <BarChart
              className="h-64"
              data={aiChartData}
              index="label"
              type="stacked"
              categories={
                aiStackMode === 'provider'
                  ? ['gemini', 'openai', 'anthropic']
                  : [
                      'auto_reply',
                      'draft',
                      'inbound_email',
                      'social_caption',
                      'playground',
                    ]
              }
              colors={
                aiStackMode === 'provider'
                  ? ['blue', 'emerald', 'amber']
                  : ['blue', 'emerald', 'amber', 'gray', 'cyan']
              }
              valueFormatter={(v) => v.toLocaleString()}
              yAxisWidth={52}
              startEndOnly={aiChartData.length > 16}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <MessageSquare className="text-primary size-4" />
                  {t('chartMessagesDailyTitle', {
                    days: analytics.message_window_days,
                  })}
                </CardTitle>
                <CardDescription className="text-xs">
                  {t('chartMessagesDailyDesc', {
                    total: analytics.message_totals.total.toLocaleString(),
                    failed: analytics.message_totals.failed.toLocaleString(),
                    rate: analytics.message_totals.failure_rate_pct,
                  })}
                </CardDescription>
              </div>
              <Badge
                variant={
                  analytics.message_totals.failure_rate_pct >= 5
                    ? 'destructive'
                    : 'secondary'
                }
                className="text-xs tabular-nums"
              >
                {analytics.message_totals.failure_rate_pct}% {t('failedLabel')}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <BarChart
              className="h-64"
              data={msgChartData}
              index="label"
              type="stacked"
              categories={['delivered', 'read', 'sent', 'failed']}
              colors={['emerald', 'cyan', 'blue', 'amber']}
              valueFormatter={(v) => v.toLocaleString()}
              yAxisWidth={44}
            />
          </CardContent>
        </Card>
      </div>

      {/* Plan Mix, Status Breakdown, and At-Risk Radar */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">{t('planMixTitle')}</CardTitle>
            <CardDescription className="text-xs">
              {t('planMixDesc')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {analytics.by_plan_tier.map((item) => {
              const pct = Math.round((item.count / maxTierCount) * 100);
              return (
                <div key={item.tier} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium capitalize">{item.tier}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {item.count.toLocaleString('en-IN')} ({item.active_count}{' '}
                      {t('activeShort')} ·{' '}
                      {formatPlanPrice(item.mrr_usd, mrrCurrency)})
                    </span>
                  </div>
                  <div className="bg-muted h-2 overflow-hidden rounded-full">
                    <div
                      className="bg-primary h-full rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">{t('statusMixTitle')}</CardTitle>
            <CardDescription className="text-xs">
              {t('statusMixDesc')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {analytics.by_subscription_status.map((item) => {
              const pct = Math.round((item.count / maxStatusCount) * 100);
              const barColor =
                item.status === 'active'
                  ? 'bg-emerald-500'
                  : item.status === 'trialing'
                    ? 'bg-blue-500'
                    : item.status === 'past_due'
                      ? 'bg-destructive'
                      : item.status === 'paused'
                        ? 'bg-amber-500'
                        : 'bg-muted-foreground/50';
              return (
                <div key={item.status} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{item.status}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {item.count}
                    </span>
                  </div>
                  <div className="bg-muted h-2 overflow-hidden rounded-full">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-1.5 text-sm">
              <AlertTriangle className="size-4 text-amber-500" />
              {t('atRiskTitle')}
            </CardTitle>
            <CardDescription className="text-xs">
              {t('atRiskDesc')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {analytics.at_risk_workspaces.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-xs">
                {t('atRiskEmpty')}
              </p>
            ) : (
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {analytics.at_risk_workspaces.map((ws) => (
                  <div
                    key={ws.id}
                    className="border-border flex flex-col gap-2 rounded-lg border p-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-foreground truncate font-semibold">
                          {ws.name}
                        </p>
                        <p className="text-muted-foreground text-[11px] capitalize">
                          {ws.plan_tier}
                          {ws.current_period_end
                            ? ` · ${formatDate(ws.current_period_end, 'medium')}`
                            : ''}
                        </p>
                      </div>
                      <Badge
                        variant={
                          ws.risk_reason === 'past_due' ||
                          ws.risk_reason === 'trial_expired'
                            ? 'destructive'
                            : 'secondary'
                        }
                        className="shrink-0 text-[10px]"
                      >
                        {t(`riskReason.${ws.risk_reason}`)}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ws.subscription_status === 'trialing' && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={extendingId === ws.id}
                          onClick={() =>
                            void handleExtend(ws.id, ws.current_period_end)
                          }
                        >
                          {extendingId === ws.id ? (
                            <Loader2 className="mr-1 size-3 animate-spin" />
                          ) : (
                            <CalendarPlus className="mr-1 size-3" />
                          )}
                          {t('extendTrial7dBtn')}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => onOpenDrawer(ws.id)}
                      >
                        <Eye className="mr-1 size-3" />
                        {t('view360Btn')}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
