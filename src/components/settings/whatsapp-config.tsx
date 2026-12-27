'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ExternalLink, Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/card';
import { SettingsPanelHead } from './settings-panel-head';
import {
  EmbeddedWhatsAppConnect,
  type EmbeddedWhatsAppStatus,
} from './embedded-whatsapp-connect';

export function WhatsAppConfig() {
  const t = useTranslations('Settings.whatsapp');
  const [status, setStatus] = useState<EmbeddedWhatsAppStatus>({
    configured: false,
    connected: false,
  });

  return (
    <section className="animate-in fade-in-50 max-w-3xl space-y-6 duration-200">
      <SettingsPanelHead title={t('title')} description={t('description')} />

      <EmbeddedWhatsAppConnect onStatusChange={setStatus} />

      {/* Payment Method & Templates Checklist Items */}
      {status.connected && (
        <div className="space-y-3">
          <Card className="border-amber-500/30 bg-amber-500/10">
            <CardContent className="flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-500" />
                <div>
                  <p className="text-foreground text-sm font-semibold">
                    {t('paymentMethodNoticeTitle')}
                  </p>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    {t('paymentMethodNoticeDesc')}
                  </p>
                </div>
              </div>
              <a
                href="https://business.facebook.com/wa/manage/home"
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'sm' }),
                  'flex min-h-[44px] shrink-0 items-center gap-1.5 border-amber-500/40 text-amber-700 hover:bg-amber-500/15 sm:min-h-0 dark:text-amber-400'
                )}
              >
                <span>{t('goToWhatsAppManager')}</span>
                <ExternalLink className="size-3.5" />
              </a>
            </CardContent>
          </Card>

          <Card className="border-border bg-card">
            <CardContent className="flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <Sparkles className="text-primary mt-0.5 size-5 shrink-0" />
                <div>
                  <p className="text-foreground text-sm font-semibold">
                    {t('templatesChecklistTitle')}
                  </p>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    {t('templatesChecklistDesc')}
                  </p>
                </div>
              </div>
              <Link
                href="/settings?tab=templates"
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'sm' }),
                  'flex min-h-[44px] shrink-0 items-center gap-1.5 sm:min-h-0'
                )}
              >
                <span>{t('manageTemplates')}</span>
              </Link>
            </CardContent>
          </Card>
        </div>
      )}
    </section>
  );
}
