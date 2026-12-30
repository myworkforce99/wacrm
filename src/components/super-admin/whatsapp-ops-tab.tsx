'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatDate, formatDateTime } from '@/lib/date';
import type {
  SocialWatchdogResponse,
  TemplateSyncResponse,
  TenantItem,
  WhatsAppDetailsResponse,
} from './types';

interface WhatsAppOpsTabProps {
  tenants: TenantItem[];
  selectedWaAccountId: string;
  onSelectAccount: (accountId: string) => void;
  waDetails: WhatsAppDetailsResponse | null;
  waLoading: boolean;
  waProbing: boolean;
  waSaving: boolean;
  waSyncingTemplates: boolean;
  lastTemplateSync: TemplateSyncResponse | null;
  socialWatchdog: SocialWatchdogResponse | null;
  socialWatchdogLoading: boolean;
  waPhoneId: string;
  onWaPhoneIdChange: (val: string) => void;
  waWabaId: string;
  onWaWabaIdChange: (val: string) => void;
  waAccessToken: string;
  onWaAccessTokenChange: (val: string) => void;
  waVerifyToken: string;
  onWaVerifyTokenChange: (val: string) => void;
  waPin: string;
  onWaPinChange: (val: string) => void;
  waMirrorMedia: boolean;
  onToggleWaMirror: (next: boolean) => void;
  onRunProbe: () => void;
  onSaveWhatsApp: () => void;
  onDeleteWhatsApp: () => void;
  onSyncTemplates: (seedStarters: boolean) => void;
  onRefreshSocialWatchdog: () => void;
  onOpenDrawer: (accountId: string) => void;
}

export function WhatsAppOpsTab({
  tenants,
  selectedWaAccountId,
  onSelectAccount,
  waDetails,
  waLoading,
  waProbing,
  waSaving,
  waSyncingTemplates,
  lastTemplateSync,
  socialWatchdog,
  socialWatchdogLoading,
  waPhoneId,
  onWaPhoneIdChange,
  waWabaId,
  onWaWabaIdChange,
  waAccessToken,
  onWaAccessTokenChange,
  waVerifyToken,
  onWaVerifyTokenChange,
  waPin,
  onWaPinChange,
  waMirrorMedia,
  onToggleWaMirror,
  onRunProbe,
  onSaveWhatsApp,
  onDeleteWhatsApp,
  onSyncTemplates,
  onRefreshSocialWatchdog,
  onOpenDrawer,
}: WhatsAppOpsTabProps) {
  const t = useTranslations('SuperAdmin');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/whatsapp/webhook`
      : '/api/whatsapp/webhook';

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      toast.success(t('copiedSuccess'));
    } catch {
      toast.error(t('copyFailed'));
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-foreground text-base font-semibold">
          {t('tabWhatsApp')}
        </h2>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('waSelectTitle')}</CardTitle>
          <CardDescription>{t('waSelectDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Select
            value={selectedWaAccountId}
            onValueChange={(v) => {
              if (v) onSelectAccount(v);
            }}
          >
            <SelectTrigger className="w-full max-w-md">
              <SelectValue placeholder={t('selectWorkspace')} />
            </SelectTrigger>
            <SelectContent>
              {tenants.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name} ({item.owner_email || item.id.slice(0, 8)})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            onClick={onRunProbe}
            disabled={!selectedWaAccountId || waProbing}
          >
            {waProbing ? (
              <Loader2 className="mr-1.5 size-4 animate-spin" />
            ) : (
              <Zap className="mr-1.5 size-4" />
            )}
            {t('runProbe')}
          </Button>
        </CardContent>
      </Card>

      {waLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="text-primary size-6 animate-spin" />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('waManualTitle')}</CardTitle>
              <CardDescription>{t('waManualDesc')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label>{t('waPhoneIdLabel')}</Label>
                <Input
                  value={waPhoneId}
                  onChange={(e) => onWaPhoneIdChange(e.target.value)}
                  placeholder="100234567890123"
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t('waWabaIdLabel')}</Label>
                <Input
                  value={waWabaId}
                  onChange={(e) => onWaWabaIdChange(e.target.value)}
                  placeholder="100234567890456"
                />
              </div>
              <div className="space-y-1.5">
                <Label>
                  {t('waAccessTokenLabel')}{' '}
                  {waDetails?.config?.has_access_token && (
                    <span className="text-muted-foreground text-xs">
                      ({t('storedLeaveBlank')})
                    </span>
                  )}
                </Label>
                <Input
                  type="password"
                  value={waAccessToken}
                  onChange={(e) => onWaAccessTokenChange(e.target.value)}
                  placeholder="EAAG..."
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>{t('waVerifyTokenLabel')}</Label>
                  <Input
                    value={waVerifyToken}
                    onChange={(e) => onWaVerifyTokenChange(e.target.value)}
                    placeholder={t('waVerifyTokenPlaceholder')}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{t('waPinLabel')}</Label>
                  <Input
                    value={waPin}
                    maxLength={6}
                    onChange={(e) =>
                      onWaPinChange(
                        e.target.value.replace(/\D/g, '').slice(0, 6)
                      )
                    }
                    placeholder="123456"
                  />
                </div>
              </div>

              <div className="border-border flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-foreground text-sm font-medium">
                    {t('mirrorInboundMedia')}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {t('mirrorInboundMediaDesc')}
                  </p>
                </div>
                <Switch
                  checked={waMirrorMedia}
                  onCheckedChange={onToggleWaMirror}
                  aria-label={t('mirrorInboundMedia')}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {waDetails?.configured ? (
                  <Button
                    variant="outline"
                    onClick={() => setConfirmResetOpen(true)}
                    disabled={waSaving}
                    className="text-destructive dark:text-red-400"
                  >
                    <Trash2 className="mr-1.5 size-4" />
                    {t('resetWaBtn')}
                  </Button>
                ) : (
                  <span />
                )}
                <Button onClick={onSaveWhatsApp} disabled={waSaving}>
                  {waSaving && (
                    <Loader2 className="mr-1.5 size-4 animate-spin" />
                  )}
                  {t('saveWaBtn')}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {t('waDiagnosticTitle')}
              </CardTitle>
              <CardDescription>{t('waDiagnosticDesc')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="border-border bg-muted/40 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="text-foreground font-semibold">
                    {t('waWebhookCallbackLabel')}
                  </p>
                  <p className="text-muted-foreground truncate font-mono">
                    {webhookUrl}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleCopyWebhook()}
                >
                  <Copy className="mr-1 size-3.5" />
                  {t('copyBtn')}
                </Button>
              </div>

              {!waDetails?.configured ? (
                <p className="text-muted-foreground text-sm">
                  {t('waNotConfigured')}
                </p>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="bg-muted/50 space-y-1 rounded-lg p-3">
                    <p>
                      <strong>{t('waMethodLabel')}:</strong>{' '}
                      {waDetails.config?.onboarding_method}
                    </p>
                    <p>
                      <strong>{t('waStatusLabel')}:</strong>{' '}
                      {waDetails.config?.status}
                    </p>
                    <p>
                      <strong>{t('waRegisteredAtLabel')}:</strong>{' '}
                      {waDetails.config?.registered_at
                        ? formatDateTime(
                            waDetails.config.registered_at,
                            'medium',
                            '—'
                          )
                        : '—'}
                    </p>
                    <p>
                      <strong>{t('waSubscribedAtLabel')}:</strong>{' '}
                      {waDetails.config?.subscribed_apps_at
                        ? formatDateTime(
                            waDetails.config.subscribed_apps_at,
                            'medium',
                            '—'
                          )
                        : '—'}
                    </p>
                    {waDetails.config?.last_registration_error && (
                      <p className="text-destructive dark:text-red-400">
                        <strong>{t('waLastErrorLabel')}:</strong>{' '}
                        {waDetails.config.last_registration_error}
                      </p>
                    )}
                  </div>

                  {waDetails.probe && (
                    <div className="border-border space-y-2 rounded-lg border p-3">
                      <div className="flex items-center gap-2 font-semibold">
                        {waDetails.probe.live ? (
                          <CheckCircle2 className="size-4 text-emerald-500" />
                        ) : (
                          <XCircle className="size-4 text-amber-500" />
                        )}
                        <span>
                          {waDetails.probe.live
                            ? t('probeLive')
                            : t('probeNotLive')}
                        </span>
                      </div>
                      <ul className="space-y-1">
                        {Object.entries(waDetails.probe.checks).map(
                          ([k, v]) => (
                            <li key={k} className="flex items-center gap-1.5">
                              {v === true ? (
                                <CheckCircle2 className="size-3.5 text-emerald-500" />
                              ) : v === false ? (
                                <XCircle className="size-3.5 text-red-500" />
                              ) : (
                                <span className="border-border size-3.5 rounded-full border" />
                              )}
                              <code>{k}</code>
                            </li>
                          )
                        )}
                      </ul>
                      {(waDetails.probe.errors ?? []).length > 0 && (
                        <ul className="text-destructive space-y-1 pt-1 dark:text-red-400">
                          {waDetails.probe.errors?.map((err, i) => (
                            <li key={i}>• {err}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {/* Template Force-Sync */}
                  <div className="border-border space-y-2 rounded-lg border p-3">
                    <p className="text-foreground text-xs font-semibold">
                      {t('waTemplateSyncTitle')}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {t('waTemplateSyncDesc')}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onSyncTemplates(false)}
                        disabled={
                          waSyncingTemplates || !waDetails.config?.waba_id
                        }
                      >
                        {waSyncingTemplates ? (
                          <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="mr-1.5 size-3.5" />
                        )}
                        {t('syncTemplatesBtn')}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onSyncTemplates(true)}
                        disabled={
                          waSyncingTemplates || !waDetails.config?.waba_id
                        }
                      >
                        <Sparkles className="mr-1.5 size-3.5" />
                        {t('syncAndSeedBtn')}
                      </Button>
                    </div>
                    {lastTemplateSync && (
                      <div className="bg-muted/50 text-muted-foreground mt-2 rounded p-2 text-xs">
                        {t('templateSyncSummary', {
                          total: lastTemplateSync.sync.total,
                          inserted: lastTemplateSync.sync.inserted,
                          updated: lastTemplateSync.sync.updated,
                        })}
                        {lastTemplateSync.starters && (
                          <span>
                            {' '}
                            ·{' '}
                            {t('templateSeedSummary', {
                              submitted: lastTemplateSync.starters.submitted,
                              skipped: lastTemplateSync.starters.skipped,
                            })}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Social Token Watchdog */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="size-4 text-amber-500" />
              {t('socialWatchdogTitle')}
            </CardTitle>
            <CardDescription>{t('socialWatchdogDesc')}</CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={onRefreshSocialWatchdog}
            disabled={socialWatchdogLoading}
          >
            <RefreshCw
              className={`mr-1.5 size-3.5 ${socialWatchdogLoading ? 'animate-spin' : ''}`}
            />
            {t('refresh')}
          </Button>
        </CardHeader>
        <CardContent>
          {socialWatchdogLoading && !socialWatchdog ? (
            <div className="flex justify-center py-6">
              <Loader2 className="text-primary size-5 animate-spin" />
            </div>
          ) : !socialWatchdog || socialWatchdog.accounts.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {t('socialWatchdogEmpty')}
            </p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {socialWatchdog.accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="border-border flex items-start justify-between gap-2 rounded-lg border p-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => onOpenDrawer(acc.account_id)}
                      className="text-foreground hover:text-primary block max-w-full truncate text-left font-semibold transition-colors"
                    >
                      {acc.account_name}
                    </button>
                    <p className="text-muted-foreground truncate">
                      {acc.platform} · {acc.display_name}
                    </p>
                    <p className="text-muted-foreground">
                      {acc.token_expires_at
                        ? formatDate(acc.token_expires_at, 'medium')
                        : t('socialNoExpiry')}
                    </p>
                  </div>
                  <Badge
                    variant={
                      acc.health_status === 'expiring_soon'
                        ? 'secondary'
                        : 'destructive'
                    }
                    className="shrink-0"
                  >
                    {t(`socialHealth.${acc.health_status}`)}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={confirmResetOpen} onOpenChange={setConfirmResetOpen}>
        <DialogContent className="border-border bg-popover max-w-md p-6">
          <DialogHeader>
            <DialogTitle>{t('confirmResetWaTitle')}</DialogTitle>
            <DialogDescription>{t('confirmResetWaDesc')}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <Button
              variant="outline"
              onClick={() => setConfirmResetOpen(false)}
              disabled={waSaving}
            >
              {t('cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={waSaving}
              onClick={() => {
                setConfirmResetOpen(false);
                onDeleteWhatsApp();
              }}
            >
              {t('resetWaBtn')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
