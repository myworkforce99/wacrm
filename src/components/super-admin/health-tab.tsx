'use client';

import { useTranslations } from 'next-intl';
import { ArrowRight, CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyIllustration } from '@/components/visuals';
import type { HealthResponse } from './types';

interface HealthTabProps {
  health: HealthResponse | null;
  loading: boolean;
  onOpenQueues?: () => void;
}

export function HealthTab({ health, loading, onOpenQueues }: HealthTabProps) {
  const t = useTranslations('SuperAdmin');

  if (loading || !health) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="text-primary size-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-foreground text-base font-semibold">
          {t('tabHealth')}
        </h2>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('healthEnvTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              label: 'INBOUND_EMAIL_DOMAIN',
              ok: health.env.inbound_email_configured,
              detail: health.env.inbound_email_domain || t('envUnset'),
            },
            {
              label: 'Meta App & Secret',
              ok: health.env.meta_app_configured,
              detail: health.env.meta_embedded_signup_configured
                ? t('envEsReady')
                : t('envEsMissing'),
            },
            {
              label: 'Stripe Billing',
              ok: health.env.stripe_configured,
              detail: health.env.stripe_configured
                ? t('envConfigured')
                : t('envMissingKeys'),
            },
            {
              label: 'CRON_SECRET',
              ok: health.env.cron_secret_configured,
              detail: health.env.cron_secret_configured
                ? t('envSet')
                : t('envUnset'),
            },
            {
              label: 'INTERNAL_API_SECRET',
              ok: health.env.internal_api_secret_configured,
              detail: health.env.internal_api_secret_configured
                ? t('envSet')
                : t('envUnset'),
            },
            {
              label: 'ENCRYPTION_KEY',
              ok: health.env.encryption_key_configured,
              detail: health.env.encryption_key_configured
                ? t('envSet')
                : t('envUnset'),
            },
          ].map((item) => (
            <div
              key={item.label}
              className="border-border flex items-center justify-between rounded-lg border p-3 text-xs"
            >
              <div>
                <p className="font-mono font-semibold">{item.label}</p>
                <p className="text-muted-foreground">{item.detail}</p>
              </div>
              {item.ok ? (
                <CheckCircle2 className="size-4 text-emerald-500" />
              ) : (
                <XCircle className="size-4 text-amber-500" />
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      {health.queue_summary && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base">
              {t('healthQueueSummaryTitle')}
            </CardTitle>
            {onOpenQueues && (
              <Button variant="outline" size="sm" onClick={onOpenQueues}>
                {t('openTriageQueuesBtn')}
                <ArrowRight className="ml-1.5 size-3.5" />
              </Button>
            )}
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: t('queueSummaryFlows'),
                count:
                  health.queue_summary.stalled_flow_runs +
                  health.queue_summary.failed_flow_runs,
                detail: t('queueSummaryFlowsDetail', {
                  stalled: health.queue_summary.stalled_flow_runs,
                  failed: health.queue_summary.failed_flow_runs,
                }),
              },
              {
                label: t('queueSummaryWebhooks'),
                count:
                  health.queue_summary.disabled_webhooks +
                  health.queue_summary.degraded_webhooks,
                detail: t('queueSummaryWebhooksDetail', {
                  disabled: health.queue_summary.disabled_webhooks,
                  degraded: health.queue_summary.degraded_webhooks,
                }),
              },
              {
                label: t('queueSummaryBroadcasts'),
                count:
                  health.queue_summary.stuck_broadcasts +
                  health.queue_summary.failed_broadcasts,
                detail: t('queueSummaryBroadcastsDetail', {
                  stuck: health.queue_summary.stuck_broadcasts,
                  failed: health.queue_summary.failed_broadcasts,
                }),
              },
              {
                label: t('queueSummaryAutomations'),
                count:
                  health.queue_summary.overdue_automations +
                  health.queue_summary.failed_social_posts,
                detail: t('queueSummaryAutomationsDetail', {
                  automations: health.queue_summary.overdue_automations,
                  social: health.queue_summary.failed_social_posts,
                }),
              },
            ].map((q) => (
              <div
                key={q.label}
                className="border-border rounded-lg border p-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground font-medium">
                    {q.label}
                  </span>
                  <span
                    className={`font-mono text-sm font-bold tabular-nums ${
                      q.count > 0 ? 'text-amber-500' : 'text-emerald-500'
                    }`}
                  >
                    {q.count}
                  </span>
                </div>
                <p className="text-muted-foreground mt-1">{q.detail}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {t('healthSocialFailures')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {health.failed_social_posts.length === 0 ? (
              <div className="flex flex-col items-center py-6 text-center">
                <EmptyIllustration
                  variant="super-admin-empty"
                  className="mb-2 h-16 md:h-20"
                />
                <p className="text-muted-foreground">{t('healthNone')}</p>
              </div>
            ) : (
              health.failed_social_posts.map((p) => (
                <div
                  key={p.id}
                  className="border-border rounded-md border p-2.5"
                >
                  <p className="font-medium">
                    {p.account_name} · {p.platform} (retries: {p.retry_count})
                  </p>
                  <p className="text-destructive mt-0.5 dark:text-red-400">
                    {p.failure_reason || 'Unknown error'}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {t('healthAutomationFailures')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {health.failed_automation_logs.length === 0 ? (
              <div className="flex flex-col items-center py-6 text-center">
                <EmptyIllustration
                  variant="super-admin-empty"
                  className="mb-2 h-16 md:h-20"
                />
                <p className="text-muted-foreground">{t('healthNone')}</p>
              </div>
            ) : (
              health.failed_automation_logs.map((l) => (
                <div
                  key={l.id}
                  className="border-border rounded-md border p-2.5"
                >
                  <p className="font-medium">{l.account_name}</p>
                  <p className="text-destructive mt-0.5 dark:text-red-400">
                    {l.error_message || 'Execution error'}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
