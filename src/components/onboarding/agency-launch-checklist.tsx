'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  CheckCircle2,
  Circle,
  Sparkles,
  Trash2,
  X,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface ChecklistState {
  dismissed: boolean;
  demoSeeded: boolean;
  whatsappDone: boolean;
  propertyDone: boolean;
  costSheetOrPortalDone: boolean;
  teamDone: boolean;
}

/**
 * Unified 4-step launch progress banner for Admins/Owners.
 * Replaces the fragmented WhatsappSetupChecklist & TeamSetupChecklist banners
 * and provides 1-click Indian sample-data load/clear controls.
 */
export function AgencyLaunchChecklist({
  onSampleDataChanged,
}: {
  onSampleDataChanged?: () => void;
}) {
  const t = useTranslations('Onboarding.checklist');
  const { accountId, canManageMembers, accountStatus } = useAuth();
  const [state, setState] = useState<ChecklistState | null>(null);
  const [sampleBusy, setSampleBusy] = useState(false);

  const loadState = useCallback(async () => {
    if (accountStatus !== 'ready' || !accountId || !canManageMembers) return;

    const supabase = createClient();
    const [accRes, waRes, propRes, memberRes, portalRes] = await Promise.all([
      supabase
        .from('accounts')
        .select('settings, cost_sheet_template_id, portal_connections')
        .eq('id', accountId)
        .single(),
      supabase
        .from('whatsapp_config')
        .select('phone_number_id, status')
        .eq('account_id', accountId)
        .maybeSingle(),
      supabase
        .from('properties')
        .select('id', { count: 'exact', head: true })
        .eq('account_id', accountId),
      supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('account_id', accountId),
      supabase
        .from('lead_routing_rules')
        .select('id', { count: 'exact', head: true })
        .eq('account_id', accountId),
    ]);

    const settings =
      (accRes.data?.settings as Record<string, unknown> | null) ?? {};
    const portalConnections =
      (accRes.data?.portal_connections as Record<
        string,
        { last_lead_at?: unknown; connected?: unknown } | undefined
      > | null) ?? {};
    const hasConnectedPortal = Object.values(portalConnections).some((entry) =>
      Boolean(entry?.last_lead_at || entry?.connected)
    );
    const dismissed =
      settings.onboarding_launch_dismissed === true ||
      (settings.whatsapp_dismissed === true &&
        settings.onboarding_dismissed === true) ||
      localStorage.getItem('wacrm_hide_launch_checklist') === 'true';

    const whatsappDone = Boolean(
      waRes.data?.phone_number_id || waRes.data?.status === 'connected'
    );
    const propertyDone = (propRes.count ?? 0) > 0;
    const costSheetOrPortalDone =
      Boolean(accRes.data?.cost_sheet_template_id) ||
      hasConnectedPortal ||
      (portalRes.count ?? 0) > 0;
    const teamDone = (memberRes.count ?? 0) >= 2;
    const demoSeeded = settings.demo_seeded === true;

    setState({
      dismissed,
      demoSeeded,
      whatsappDone,
      propertyDone,
      costSheetOrPortalDone,
      teamDone,
    });
  }, [accountId, canManageMembers, accountStatus]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadState();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadState]);

  if (!canManageMembers || !state || state.dismissed) return null;

  const steps = [
    {
      key: 'whatsapp',
      done: state.whatsappDone,
      title: t('step1Title'),
      desc: t('step1Desc'),
      href: '/settings?tab=whatsapp',
    },
    {
      key: 'property',
      done: state.propertyDone,
      title: t('step2Title'),
      desc: t('step2Desc'),
      href: '/properties',
    },
    {
      key: 'costSheetOrPortal',
      done: state.costSheetOrPortalDone,
      title: t('step3Title'),
      desc: t('step3Desc'),
      href: '/settings?tab=cost-sheet',
    },
    {
      key: 'team',
      done: state.teamDone,
      title: t('step4Title'),
      desc: t('step4Desc'),
      href: '/settings?tab=members',
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  // Auto-hide checklist once every launch step is complete.
  if (completedCount === steps.length) return null;

  const handleDismiss = async () => {
    setState((prev) => (prev ? { ...prev, dismissed: true } : prev));
    try {
      const res = await fetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settings: { onboarding_launch_dismissed: true },
        }),
      });
      if (!res.ok) {
        localStorage.setItem('wacrm_hide_launch_checklist', 'true');
      }
    } catch {
      localStorage.setItem('wacrm_hide_launch_checklist', 'true');
    }
  };

  const handleLoadSample = async () => {
    setSampleBusy(true);
    try {
      const res = await fetch('/api/account/demo-seed', { method: 'POST' });
      if (!res.ok) throw new Error('Seed failed');
      toast.success(t('sampleLoadedToast'));
      await loadState();
      onSampleDataChanged?.();
    } catch {
      toast.error(t('sampleErrorToast'));
    } finally {
      setSampleBusy(false);
    }
  };

  const handleClearSample = async () => {
    setSampleBusy(true);
    try {
      const res = await fetch('/api/account/demo-seed', { method: 'DELETE' });
      if (!res.ok) throw new Error('Clear failed');
      toast.success(t('sampleClearedToast'));
      await loadState();
      onSampleDataChanged?.();
    } catch {
      toast.error(t('sampleErrorToast'));
    } finally {
      setSampleBusy(false);
    }
  };

  return (
    <section className="border-primary/20 bg-primary/5 relative overflow-hidden rounded-xl border p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-foreground text-sm font-semibold sm:text-base">
              {t('title')}
            </h2>
            <span className="bg-primary/15 text-primary rounded-full px-2 py-0.5 text-[11px] font-semibold">
              {t('progress', { done: completedCount, total: steps.length })}
            </span>
          </div>
          <p className="text-muted-foreground mt-0.5 text-xs">
            {t('subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!state.demoSeeded && !state.propertyDone && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={sampleBusy}
              onClick={handleLoadSample}
              className="border-primary/30 bg-card h-8 gap-1.5 text-xs"
            >
              {sampleBusy ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Sparkles className="text-primary size-3.5" />
              )}
              {sampleBusy ? t('loadingSample') : t('loadSampleBtn')}
            </Button>
          )}
          {state.demoSeeded && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={sampleBusy}
              onClick={handleClearSample}
              className="h-8 gap-1.5 text-xs"
            >
              {sampleBusy ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Trash2 className="size-3.5" />
              )}
              {sampleBusy ? t('clearingSample') : t('clearSampleBtn')}
            </Button>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={handleDismiss}
        aria-label={t('dismiss')}
        title={t('dismiss')}
        className="text-muted-foreground hover:bg-muted hover:text-foreground absolute top-3.5 right-3.5 rounded-md p-1.5"
      >
        <X className="size-4" />
      </button>

      {/* Progress bar */}
      <div className="bg-muted mt-3 h-1.5 w-full overflow-hidden rounded-full">
        <div
          className="bg-primary h-full rounded-full transition-all duration-300"
          style={{
            width: `${Math.round((completedCount / steps.length) * 100)}%`,
          }}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((step) => (
          <Link
            key={step.key}
            href={step.href}
            className={cn(
              'border-border bg-card hover:border-primary/40 flex items-start gap-2.5 rounded-lg border p-3 transition-colors',
              step.done && 'bg-card/60 opacity-80'
            )}
          >
            {step.done ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />
            ) : (
              <Circle className="text-muted-foreground mt-0.5 size-4 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <p
                  className={cn(
                    'text-foreground truncate text-xs font-semibold',
                    step.done && 'line-through'
                  )}
                >
                  {step.title}
                </p>
                {!step.done && (
                  <ArrowRight className="text-muted-foreground size-3 shrink-0" />
                )}
              </div>
              <p className="text-muted-foreground mt-0.5 line-clamp-2 text-[11px]">
                {step.desc}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
