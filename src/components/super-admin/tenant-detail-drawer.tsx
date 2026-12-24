'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import {
  CalendarPlus,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatDate, formatDateTime } from '@/lib/date';
import type { TenantDetailResponse, TenantItem } from './types';

interface TenantDetailDrawerProps {
  accountId: string | null;
  refreshKey?: number;
  onClose: () => void;
  onOpenWhatsApp: (accountId: string) => void;
  onEditTenant: (tenant: TenantItem) => void;
  onExtendTrial: (
    accountId: string,
    currentPeriodEnd: string | null
  ) => Promise<void>;
  onTenantMutated: () => Promise<void>;
}

export function TenantDetailDrawer({
  accountId,
  refreshKey = 0,
  onClose,
  onOpenWhatsApp,
  onEditTenant,
  onExtendTrial,
  onTenantMutated,
}: TenantDetailDrawerProps) {
  const t = useTranslations('SuperAdmin');
  const [detail, setDetail] = useState<TenantDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncingStripe, setSyncingStripe] = useState(false);
  const [extendingTrial, setExtendingTrial] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadDetail = useCallback(
    async (id: string) => {
      setLoading(true);
      try {
        const res = await fetch(`/api/super-admin/tenants/${id}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error || t('loadFailed'));
          return;
        }
        setDetail(data as TenantDetailResponse);
      } catch {
        toast.error(t('loadFailed'));
      } finally {
        setLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    if (!accountId) {
      setDetail(null);
      return;
    }
    const timer = setTimeout(() => {
      void loadDetail(accountId);
    }, 0);
    return () => clearTimeout(timer);
  }, [accountId, refreshKey, loadDetail]);

  const handleSyncStripe = async () => {
    if (!accountId) return;
    setSyncingStripe(true);
    try {
      const res = await fetch(
        `/api/super-admin/tenants/${accountId}/sync-stripe`,
        { method: 'POST' }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return;
      }
      toast.success(t('stripeSynced'));
      await Promise.all([loadDetail(accountId), onTenantMutated()]);
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setSyncingStripe(false);
    }
  };

  const handleExtendTrialClick = async () => {
    if (!accountId || !detail) return;
    setExtendingTrial(true);
    try {
      await onExtendTrial(accountId, detail.tenant.current_period_end);
      await loadDetail(accountId);
    } finally {
      setExtendingTrial(false);
    }
  };

  const handleDownloadDiagnostic = async () => {
    if (!accountId) return;
    setExporting(true);
    try {
      const res = await fetch(
        `/api/super-admin/tenants/${accountId}?export=1`,
        {
          cache: 'no-store',
        }
      );
      if (!res.ok) {
        toast.error(t('loadFailed'));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `diagnostic-${accountId}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(t('diagnosticDownloaded'));
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setExporting(false);
    }
  };

  const handleEditFromDrawer = () => {
    if (!detail) return;
    const owner = detail.members.find((m) => m.account_role === 'owner');
    onEditTenant({
      id: detail.tenant.id,
      name: detail.tenant.name,
      owner_name: owner?.full_name ?? null,
      owner_email: owner?.email ?? null,
      subscription_status: detail.tenant.subscription_status,
      plan_tier: detail.tenant.plan_tier,
      seat_limit: detail.tenant.seat_limit,
      current_period_end: detail.tenant.current_period_end,
      ai_monthly_token_limit: detail.tenant.ai_monthly_token_limit,
      stripe_customer_id: detail.tenant.stripe_customer_id,
      stripe_subscription_id: detail.tenant.stripe_subscription_id,
      member_count: detail.members.length,
      ai_tokens_this_month: detail.tenant.ai_tokens_this_month,
      created_at: detail.tenant.created_at,
      whatsapp: detail.whatsapp,
    });
  };

  const handleCopy = async (value: string | null | undefined) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t('copiedSuccess'));
    } catch {
      toast.error(t('copyFailed'));
    }
  };

  return (
    <Sheet
      open={Boolean(accountId)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="w-full overflow-y-auto p-0 sm:w-full sm:max-w-2xl"
      >
        <SheetHeader className="border-border border-b p-5 pr-12">
          <div className="flex flex-wrap items-center gap-2">
            <SheetTitle className="text-base font-bold">
              {detail?.tenant.name ?? t('drawerTitle')}
            </SheetTitle>
            {detail && (
              <>
                <Badge variant="outline" className="capitalize">
                  {detail.tenant.plan_tier}
                </Badge>
                <Badge
                  variant={
                    detail.tenant.subscription_status === 'active' ||
                    detail.tenant.subscription_status === 'trialing'
                      ? 'default'
                      : 'destructive'
                  }
                >
                  {detail.tenant.subscription_status}
                </Badge>
              </>
            )}
          </div>
          <SheetDescription className="flex items-center gap-1.5 font-mono text-xs">
            <span>{accountId ?? ''}</span>
            {accountId && (
              <button
                type="button"
                onClick={() => void handleCopy(accountId)}
                aria-label={t('copyBtn')}
                className="text-muted-foreground hover:text-foreground inline-flex items-center rounded p-0.5 transition-colors"
              >
                <Copy className="size-3" />
              </button>
            )}
          </SheetDescription>

          {detail && (
            <div className="flex flex-wrap gap-2 pt-3">
              <Button
                variant="outline"
                size="sm"
                disabled={extendingTrial}
                onClick={() => void handleExtendTrialClick()}
              >
                {extendingTrial ? (
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                ) : (
                  <CalendarPlus className="mr-1.5 size-3.5" />
                )}
                {t('extendTrial7dBtn')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={
                  syncingStripe || !detail.tenant.stripe_subscription_id
                }
                onClick={() => void handleSyncStripe()}
              >
                {syncingStripe ? (
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="mr-1.5 size-3.5" />
                )}
                {t('syncStripeBtn')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onClose();
                  onOpenWhatsApp(detail.tenant.id);
                }}
              >
                <MessageSquare className="mr-1.5 size-3.5" />
                {t('waOpsBtn')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleEditFromDrawer}
              >
                <SlidersHorizontal className="mr-1.5 size-3.5" />
                {t('editOpsBtn')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={exporting}
                onClick={() => void handleDownloadDiagnostic()}
              >
                {exporting ? (
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                ) : (
                  <Download className="mr-1.5 size-3.5" />
                )}
                {t('exportDiagnosticBtn')}
              </Button>
            </div>
          )}
        </SheetHeader>

        {loading || !detail ? (
          <div className="flex justify-center py-16">
            <Loader2 className="text-primary size-6 animate-spin" />
          </div>
        ) : (
          <div className="p-5">
            <Tabs defaultValue="overview">
              <TabsList className="mb-4 flex h-auto flex-wrap gap-1">
                <TabsTrigger value="overview">
                  {t('drawerOverview')}
                </TabsTrigger>
                <TabsTrigger value="members">
                  {t('drawerMembers')} ({detail.members.length})
                </TabsTrigger>
                <TabsTrigger value="integrations">
                  {t('drawerIntegrations')}
                </TabsTrigger>
                <TabsTrigger value="audit">{t('drawerAuditLogs')}</TabsTrigger>
              </TabsList>

              <TabsContent value="overview" className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {(
                    [
                      ['contacts', detail.counts.contacts],
                      ['conversations', detail.counts.conversations],
                      ['properties', detail.counts.properties],
                      ['siteVisits', detail.counts.site_visits],
                      ['deals', detail.counts.deals],
                    ] as const
                  ).map(([key, count]) => (
                    <div
                      key={key}
                      className="border-border bg-muted/30 rounded-lg border p-3"
                    >
                      <p className="text-muted-foreground text-[11px]">
                        {t(`countLabels.${key}`)}
                      </p>
                      <p className="text-foreground mt-0.5 text-lg font-bold tabular-nums">
                        {count.toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="border-border space-y-2 rounded-lg border p-4 text-xs">
                  <h3 className="text-foreground font-semibold">
                    {t('drawerBillingSection')}
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <span className="text-muted-foreground">
                        {t('periodEndLabel')}:
                      </span>{' '}
                      <span className="font-medium">
                        {detail.tenant.current_period_end
                          ? formatDate(
                              detail.tenant.current_period_end,
                              'medium',
                              '—'
                            )
                          : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">
                        {t('seatLimitLabel')}:
                      </span>{' '}
                      <span className="font-medium tabular-nums">
                        {detail.members.length} / {detail.tenant.seat_limit}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">
                        {t('aiMonthlyCapLabel')}:
                      </span>{' '}
                      <span className="font-medium tabular-nums">
                        {detail.tenant.ai_tokens_this_month.toLocaleString()} /{' '}
                        {detail.tenant.ai_monthly_token_limit != null
                          ? detail.tenant.ai_monthly_token_limit.toLocaleString()
                          : t('unlimited')}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">
                        {t('currencyLabel')}:
                      </span>{' '}
                      <span className="font-medium">
                        {detail.tenant.default_currency ?? 'INR'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 sm:col-span-2">
                      <span className="text-muted-foreground">
                        Stripe Customer:
                      </span>{' '}
                      <code>{detail.tenant.stripe_customer_id ?? '—'}</code>
                      {detail.tenant.stripe_customer_id && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(detail.tenant.stripe_customer_id)
                            }
                            aria-label={t('copyBtn')}
                            className="text-muted-foreground hover:text-foreground inline-flex items-center rounded p-0.5"
                          >
                            <Copy className="size-3" />
                          </button>
                          <a
                            href={`https://dashboard.stripe.com/customers/${encodeURIComponent(detail.tenant.stripe_customer_id)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary inline-flex items-center gap-0.5 hover:underline"
                          >
                            <span>Stripe</span>
                            <ExternalLink className="size-3" />
                          </a>
                        </>
                      )}
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-muted-foreground">
                        Stripe Subscription:
                      </span>{' '}
                      <code>{detail.tenant.stripe_subscription_id ?? '—'}</code>
                    </div>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="members" className="space-y-4">
                <div className="space-y-2">
                  <h3 className="text-foreground flex items-center gap-1.5 text-xs font-semibold">
                    <Users className="size-3.5" />
                    {t('drawerMembers')}
                  </h3>
                  <div className="divide-border border-border divide-y rounded-lg border">
                    {detail.members.map((m) => (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="text-foreground font-medium">
                            {m.full_name || m.email || m.user_id}
                          </p>
                          <p className="text-muted-foreground truncate">
                            {m.email || m.user_id}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline" className="capitalize">
                            {m.account_role}
                          </Badge>
                          <Badge
                            variant={m.is_available ? 'secondary' : 'outline'}
                          >
                            {m.is_available
                              ? t('memberAvailable')
                              : t('memberUnavailable')}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {detail.pending_invitations.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-foreground text-xs font-semibold">
                      {t('drawerPendingInvites')} (
                      {detail.pending_invitations.length})
                    </h3>
                    <div className="divide-border border-border divide-y rounded-lg border">
                      {detail.pending_invitations.map((inv) => (
                        <div
                          key={inv.id}
                          className="flex items-center justify-between gap-2 p-3 text-xs"
                        >
                          <div>
                            <p className="font-medium">
                              {inv.label || inv.id.slice(0, 8)}
                            </p>
                            <p className="text-muted-foreground">
                              {t('expiresLabel')}:{' '}
                              {formatDate(inv.expires_at, 'medium')}
                            </p>
                          </div>
                          <Badge variant="outline" className="capitalize">
                            {inv.role}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="integrations" className="space-y-4 text-xs">
                <div className="border-border space-y-2 rounded-lg border p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-foreground font-semibold">
                      WhatsApp Cloud API
                    </h3>
                    {detail.whatsapp.configured ? (
                      <Badge
                        variant={
                          detail.whatsapp.registered_at
                            ? 'default'
                            : 'destructive'
                        }
                      >
                        {detail.whatsapp.status}
                      </Badge>
                    ) : (
                      <Badge variant="outline">{t('notConfiguredShort')}</Badge>
                    )}
                  </div>
                  {detail.whatsapp.configured && (
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      <p className="flex items-center gap-1.5">
                        <span className="text-muted-foreground">Phone ID:</span>{' '}
                        <code>{detail.whatsapp.phone_number_id}</code>
                        {detail.whatsapp.phone_number_id && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(detail.whatsapp.phone_number_id)
                            }
                            aria-label={t('copyBtn')}
                            className="text-muted-foreground hover:text-foreground inline-flex items-center rounded p-0.5"
                          >
                            <Copy className="size-3" />
                          </button>
                        )}
                      </p>
                      <p className="flex items-center gap-1.5">
                        <span className="text-muted-foreground">WABA ID:</span>{' '}
                        <code>{detail.whatsapp.waba_id ?? '—'}</code>
                        {detail.whatsapp.waba_id && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(detail.whatsapp.waba_id)
                            }
                            aria-label={t('copyBtn')}
                            className="text-muted-foreground hover:text-foreground inline-flex items-center rounded p-0.5"
                          >
                            <Copy className="size-3" />
                          </button>
                        )}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Method:</span>{' '}
                        {detail.whatsapp.onboarding_method}
                      </p>
                      <p className="flex items-center gap-1">
                        {detail.whatsapp.has_access_token ? (
                          <CheckCircle2 className="size-3.5 text-emerald-500" />
                        ) : (
                          <XCircle className="text-destructive size-3.5" />
                        )}
                        Access token
                      </p>
                      {detail.whatsapp.last_registration_error && (
                        <p className="text-destructive sm:col-span-2">
                          {detail.whatsapp.last_registration_error}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="border-border space-y-2 rounded-lg border p-4">
                  <h3 className="text-foreground font-semibold">
                    {t('drawerSocialAndPortals')}
                  </h3>
                  <p>
                    <span className="text-muted-foreground">
                      Inbound Email Prefix:
                    </span>{' '}
                    <code>{detail.tenant.inbound_email_prefix ?? '—'}</code>
                  </p>
                  {detail.social_accounts.length === 0 ? (
                    <p className="text-muted-foreground">
                      {t('noSocialConnected')}
                    </p>
                  ) : (
                    <div className="space-y-1.5 pt-1">
                      {detail.social_accounts.map((sa) => (
                        <div
                          key={sa.id}
                          className="bg-muted/40 flex items-center justify-between rounded-md px-2.5 py-1.5"
                        >
                          <span className="font-medium">
                            {sa.platform} · {sa.display_name}
                          </span>
                          <Badge
                            variant={sa.is_active ? 'secondary' : 'destructive'}
                          >
                            {sa.is_active ? 'active' : 'inactive'}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border-border space-y-2 rounded-lg border p-4">
                  <h3 className="text-foreground flex items-center gap-1.5 font-semibold">
                    <KeyRound className="size-3.5" />
                    {t('drawerApiKeys')} ({detail.api_keys.length})
                  </h3>
                  {detail.api_keys.length === 0 ? (
                    <p className="text-muted-foreground">{t('noApiKeys')}</p>
                  ) : (
                    <div className="space-y-1.5">
                      {detail.api_keys.map((k) => (
                        <div
                          key={k.id}
                          className="bg-muted/40 flex flex-wrap items-center justify-between gap-2 rounded-md px-2.5 py-1.5"
                        >
                          <div>
                            <span className="font-medium">{k.name}</span> ·{' '}
                            <code>{k.key_prefix}</code>
                          </div>
                          <span className="text-muted-foreground text-[11px]">
                            {k.scopes.join(', ')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="audit" className="space-y-2">
                {detail.audit_logs.length === 0 ? (
                  <p className="text-muted-foreground py-8 text-center text-xs">
                    {t('noAuditLogs')}
                  </p>
                ) : (
                  <div className="divide-border border-border divide-y rounded-lg border text-xs">
                    {detail.audit_logs.map((log) => (
                      <div key={log.id} className="space-y-0.5 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-semibold">
                            <ShieldAlert className="text-muted-foreground size-3.5" />
                            {log.action}
                          </span>
                          <span className="text-muted-foreground text-[11px]">
                            {formatDateTime(log.created_at, 'medium')}
                          </span>
                        </div>
                        <p className="text-muted-foreground text-[11px]">
                          {log.actor_email ?? 'system'}
                          {log.entity_type ? ` · ${log.entity_type}` : ''}
                          {log.ip_address ? ` · ${log.ip_address}` : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
