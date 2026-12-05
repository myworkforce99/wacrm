'use client';

import { useTranslations } from 'next-intl';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { HealthResponse } from './types';

interface HealthTabProps {
  health: HealthResponse | null;
  loading: boolean;
}

export function HealthTab({ health, loading }: HealthTabProps) {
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
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('healthEnvTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              label: 'INBOUND_EMAIL_DOMAIN',
              ok: health.env.inbound_email_configured,
              detail: health.env.inbound_email_domain || 'unset',
            },
            {
              label: 'Meta App & Secret',
              ok: health.env.meta_app_configured,
              detail: health.env.meta_embedded_signup_configured
                ? 'Embedded Signup ready'
                : 'ES config missing',
            },
            {
              label: 'Stripe Billing',
              ok: health.env.stripe_configured,
              detail: health.env.stripe_configured
                ? 'Configured'
                : 'Missing keys',
            },
            {
              label: 'CRON_SECRET',
              ok: health.env.cron_secret_configured,
              detail: health.env.cron_secret_configured ? 'Set' : 'Unset',
            },
            {
              label: 'INTERNAL_API_SECRET',
              ok: health.env.internal_api_secret_configured,
              detail: health.env.internal_api_secret_configured
                ? 'Set'
                : 'Unset',
            },
            {
              label: 'ENCRYPTION_KEY',
              ok: health.env.encryption_key_configured,
              detail: health.env.encryption_key_configured ? 'Set' : 'Unset',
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

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {t('healthSocialFailures')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {health.failed_social_posts.length === 0 ? (
              <p className="text-muted-foreground">{t('healthNone')}</p>
            ) : (
              health.failed_social_posts.map((p) => (
                <div
                  key={p.id}
                  className="border-border rounded-md border p-2.5"
                >
                  <p className="font-medium">
                    {p.account_name} · {p.platform} (retries: {p.retry_count})
                  </p>
                  <p className="text-destructive mt-0.5">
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
              <p className="text-muted-foreground">{t('healthNone')}</p>
            ) : (
              health.failed_automation_logs.map((l) => (
                <div
                  key={l.id}
                  className="border-border rounded-md border p-2.5"
                >
                  <p className="font-medium">{l.account_name}</p>
                  <p className="text-destructive mt-0.5">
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
