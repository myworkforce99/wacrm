'use client';

import Link from 'next/link';
import { BarChart3, ArrowUpRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { SourceRoiRow } from '@/lib/dashboard/types';
import { formatCurrencyShort, formatINR } from '@/lib/currency';
import { SourceBadge } from '@/components/ui/source-badge';
import { Skeleton } from './skeleton';
import { Button } from '@/components/ui/button';

interface LeadSourceRoiProps {
  rows: SourceRoiRow[] | null;
  loading: boolean;
  currency: string;
  canManageIntegrations?: boolean;
}

export function LeadSourceRoi({
  rows,
  loading,
  currency,
  canManageIntegrations = false,
}: LeadSourceRoiProps) {
  const t = useTranslations('Dashboard.sourceRoi');
  const maxLeads = Math.max(1, ...(rows ?? []).map((r) => r.leads));

  return (
    <section className="border-border bg-card flex h-full flex-col rounded-xl border">
      <header className="border-border flex items-start justify-between gap-2 border-b px-5 py-4">
        <div>
          <h2 className="text-foreground text-sm font-semibold">
            {t('title')}
          </h2>
          <p className="text-muted-foreground mt-0.5 text-xs">
            {t('description')}
          </p>
        </div>
        {canManageIntegrations && (
          <Link
            href="/integrations"
            className="text-primary hover:text-primary/80 inline-flex shrink-0 items-center gap-1 text-xs font-medium hover:underline"
          >
            {t('connectPortals')}
            <ArrowUpRight className="size-3.5" />
          </Link>
        )}
      </header>

      <div className="flex flex-1 flex-col p-5">
        {loading || !rows ? (
          <Skeleton className="h-56 w-full" />
        ) : rows.length === 0 ? (
          <div className="border-border bg-card/40 flex h-full min-h-40 flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center">
            <div className="bg-muted text-muted-foreground flex h-10 w-10 items-center justify-center rounded-full">
              <BarChart3 className="h-5 w-5" />
            </div>
            <p className="text-muted-foreground text-sm font-medium">
              {t('emptyTitle')}
            </p>
            <p className="text-muted-foreground max-w-xs text-xs">
              {t('emptyHint')}
            </p>
            {canManageIntegrations && (
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link href="/integrations" />}
                className="mt-2 text-xs"
              >
                {t('connectPortals')}
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="text-muted-foreground grid grid-cols-[minmax(0,1.6fr)_auto_auto_auto] items-center gap-3 text-[11px] font-semibold tracking-wider uppercase">
              <span>{t('colSource')}</span>
              <span className="w-11 text-right">{t('colLeads')}</span>
              <span className="w-11 text-right">{t('colVisits')}</span>
              <span className="w-20 text-right">{t('colValue')}</span>
            </div>

            <div className="space-y-2.5">
              {rows.map((row) => {
                const barPct = Math.max(
                  6,
                  Math.round((row.leads / maxLeads) * 100)
                );
                return (
                  <div key={row.source} className="space-y-1">
                    <div className="grid grid-cols-[minmax(0,1.6fr)_auto_auto_auto] items-center gap-3 text-xs">
                      <div className="flex min-w-0 items-center gap-2">
                        <SourceBadge source={row.source} />
                        {row.wonDeals > 0 && (
                          <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                            {row.wonDeals} {t('colWon')}
                          </span>
                        )}
                      </div>
                      <span className="text-foreground w-11 text-right font-semibold tabular-nums">
                        {row.leads}
                      </span>
                      <span className="text-muted-foreground w-11 text-right tabular-nums">
                        {row.visits}
                      </span>
                      <span className="text-foreground w-20 text-right font-semibold tabular-nums">
                        {row.pipelineValue > 0
                          ? currency === 'INR'
                            ? formatINR(row.pipelineValue)
                            : formatCurrencyShort(row.pipelineValue, currency)
                          : '—'}
                      </span>
                    </div>
                    <div className="bg-muted/70 h-1.5 w-full overflow-hidden rounded-full">
                      <div
                        className="bg-primary/80 h-full rounded-full transition-all"
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
