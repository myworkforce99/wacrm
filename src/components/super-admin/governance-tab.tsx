'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import {
  FileCheck2,
  History,
  Loader2,
  Megaphone,
  Power,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { formatDateTime } from '@/lib/date';
import type {
  DataDeletionRequestItem,
  PlatformAdminItem,
  PlatformSettingsState,
  SuperAdminAuditLogItem,
  TenantItem,
} from './types';

interface GovernanceTabProps {
  tenants: TenantItem[];
  settings: PlatformSettingsState | null;
  admins: PlatformAdminItem[];
  auditLogs: SuperAdminAuditLogItem[];
  auditActionFilter: string;
  auditAccountFilter: string;
  onAuditActionFilterChange: (action: string) => void;
  onAuditAccountFilterChange: (accountId: string) => void;
  deletions: DataDeletionRequestItem[];
  loading: boolean;
  savingSettings: boolean;
  onRefresh: () => void;
  onSaveSettings: (patch: Partial<PlatformSettingsState>) => Promise<boolean>;
  onAddAdmin: (email: string, note: string) => Promise<boolean>;
  onRemoveAdmin: (userId: string) => Promise<void>;
  onOpenDrawer: (accountId: string) => void;
}

export function GovernanceTab({
  tenants,
  settings,
  admins,
  auditLogs,
  auditActionFilter,
  auditAccountFilter,
  onAuditActionFilterChange,
  onAuditAccountFilterChange,
  deletions,
  loading,
  savingSettings,
  onRefresh,
  onSaveSettings,
  onAddAdmin,
  onRemoveAdmin,
  onOpenDrawer,
}: GovernanceTabProps) {
  const t = useTranslations('SuperAdmin');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminNote, setNewAdminNote] = useState('');
  const [addingAdmin, setAddingAdmin] = useState(false);

  const [confirmKillSwitch, setConfirmKillSwitch] = useState<{
    key:
      | 'ai_auto_reply_enabled'
      | 'broadcasts_enabled'
      | 'social_publishing_enabled';
    label: string;
  } | null>(null);
  const [confirmRevokeAdmin, setConfirmRevokeAdmin] = useState<{
    userId: string;
    email: string;
  } | null>(null);

  const [bannerDraft, setBannerDraft] = useState<string | null>(null);
  const [bannerToneDraft, setBannerToneDraft] = useState<
    'info' | 'warning' | 'critical' | null
  >(null);
  const [bannerActiveDraft, setBannerActiveDraft] = useState<boolean | null>(
    null
  );

  const effectiveBannerMsg =
    bannerDraft !== null
      ? bannerDraft
      : (settings?.maintenance_banner_message ?? '');
  const effectiveBannerTone =
    bannerToneDraft !== null
      ? bannerToneDraft
      : (settings?.maintenance_banner_tone ?? 'warning');
  const effectiveBannerActive =
    bannerActiveDraft !== null
      ? bannerActiveDraft
      : (settings?.maintenance_banner_active ?? false);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminEmail.trim()) return;
    setAddingAdmin(true);
    try {
      const ok = await onAddAdmin(newAdminEmail.trim(), newAdminNote.trim());
      if (ok) {
        setNewAdminEmail('');
        setNewAdminNote('');
      }
    } finally {
      setAddingAdmin(false);
    }
  };

  if (loading && !settings) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="text-primary size-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-foreground text-base font-semibold">
            {t('governanceTitle')}
          </h2>
          <p className="text-muted-foreground text-xs">{t('governanceDesc')}</p>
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

      {/* Global Kill-Switches & Incident Banner */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Power className="size-4 text-amber-500" />
              {t('killSwitchesTitle')}
            </CardTitle>
            <CardDescription>{t('killSwitchesDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              {
                key: 'ai_auto_reply_enabled' as const,
                label: t('killSwitchAi'),
                desc: t('killSwitchAiDesc'),
                value: settings?.ai_auto_reply_enabled ?? true,
              },
              {
                key: 'broadcasts_enabled' as const,
                label: t('killSwitchBroadcasts'),
                desc: t('killSwitchBroadcastsDesc'),
                value: settings?.broadcasts_enabled ?? true,
              },
              {
                key: 'social_publishing_enabled' as const,
                label: t('killSwitchSocial'),
                desc: t('killSwitchSocialDesc'),
                value: settings?.social_publishing_enabled ?? true,
              },
            ].map((item) => (
              <div
                key={item.key}
                className="border-border flex items-center justify-between gap-3 rounded-lg border p-3"
              >
                <div className="min-w-0">
                  <p className="text-foreground text-sm font-medium">
                    {item.label}
                  </p>
                  <p className="text-muted-foreground text-xs">{item.desc}</p>
                </div>
                <Switch
                  checked={item.value}
                  disabled={savingSettings}
                  aria-label={item.label}
                  onCheckedChange={(checked) => {
                    if (!checked) {
                      setConfirmKillSwitch({
                        key: item.key,
                        label: item.label,
                      });
                    } else {
                      void onSaveSettings({ [item.key]: true });
                    }
                  }}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Megaphone className="text-primary size-4" />
              {t('bannerEditorTitle')}
            </CardTitle>
            <CardDescription>{t('bannerEditorDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="border-border flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-foreground text-sm font-medium">
                  {t('bannerActiveLabel')}
                </p>
                <p className="text-muted-foreground text-xs">
                  {t('bannerActiveDesc')}
                </p>
              </div>
              <Switch
                checked={effectiveBannerActive}
                aria-label={t('bannerActiveLabel')}
                onCheckedChange={(checked) => setBannerActiveDraft(checked)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label className="text-xs">{t('bannerToneLabel')}</Label>
                <Select
                  value={effectiveBannerTone}
                  onValueChange={(v) =>
                    setBannerToneDraft(
                      (v as 'info' | 'warning' | 'critical') || 'warning'
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="info">info</SelectItem>
                    <SelectItem value="warning">warning</SelectItem>
                    <SelectItem value="critical">critical</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs">{t('bannerMessageLabel')}</Label>
                <Input
                  value={effectiveBannerMsg}
                  onChange={(e) => setBannerDraft(e.target.value)}
                  placeholder={t('bannerMessagePlaceholder')}
                />
              </div>
            </div>

            <Button
              disabled={savingSettings}
              onClick={() => {
                if (effectiveBannerActive && !effectiveBannerMsg.trim()) {
                  toast.error(t('bannerMessageRequired'));
                  return;
                }
                void onSaveSettings({
                  maintenance_banner_active: effectiveBannerActive,
                  maintenance_banner_tone: effectiveBannerTone,
                  maintenance_banner_message: effectiveBannerMsg.trim() || null,
                }).then((ok) => {
                  if (ok) {
                    setBannerDraft(null);
                    setBannerToneDraft(null);
                    setBannerActiveDraft(null);
                  }
                });
              }}
            >
              {savingSettings && (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              )}
              {t('saveBannerBtn')}
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Platform Admins Roster */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Shield className="text-primary size-4" />
            {t('adminsRosterTitle')}
          </CardTitle>
          <CardDescription>{t('adminsRosterDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={handleAddSubmit}
            className="flex flex-wrap items-end gap-3"
          >
            <div className="min-w-[220px] flex-1 space-y-1">
              <Label className="text-xs">{t('adminEmailLabel')}</Label>
              <Input
                type="email"
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="operator@company.com"
              />
            </div>
            <div className="min-w-[180px] flex-1 space-y-1">
              <Label className="text-xs">{t('adminNoteLabel')}</Label>
              <Input
                value={newAdminNote}
                onChange={(e) => setNewAdminNote(e.target.value)}
                placeholder={t('adminNotePlaceholder')}
              />
            </div>
            <Button type="submit" disabled={addingAdmin || !newAdminEmail}>
              {addingAdmin ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : (
                <UserPlus className="mr-1.5 size-4" />
              )}
              {t('addAdminBtn')}
            </Button>
          </form>

          <div className="space-y-2">
            {admins.map((item, idx) => (
              <div
                key={`${item.source}-${item.user_id ?? item.email ?? idx}`}
                className="border-border flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-foreground font-semibold">
                      {item.email || item.user_id}
                    </span>
                    <Badge
                      variant={item.source === 'env' ? 'secondary' : 'outline'}
                    >
                      {item.source === 'env'
                        ? t('adminSourceEnv')
                        : t('adminSourceDb')}
                    </Badge>
                  </div>
                  {item.note && (
                    <p className="text-muted-foreground">{item.note}</p>
                  )}
                </div>
                {item.removable && item.user_id ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() =>
                      setConfirmRevokeAdmin({
                        userId: item.user_id!,
                        email: item.email || item.user_id!,
                      })
                    }
                  >
                    <Trash2 className="mr-1 size-3.5" />
                    {t('removeAdminBtn')}
                  </Button>
                ) : (
                  <span className="text-muted-foreground">
                    {t('envManagedLabel')}
                  </span>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Audit Logs & Meta GDPR Deletion Queue */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="size-4" />
              {t('superAuditLogsTitle')}
            </CardTitle>
            <CardDescription>{t('superAuditLogsDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Select
                value={auditActionFilter || 'all'}
                onValueChange={(v) =>
                  onAuditActionFilterChange(v === 'all' || !v ? '' : v)
                }
              >
                <SelectTrigger className="w-full sm:w-[190px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('allActions')}</SelectItem>
                  <SelectItem value="tenant.updated">tenant.updated</SelectItem>
                  <SelectItem value="tenant.trial_extended">
                    tenant.trial_extended
                  </SelectItem>
                  <SelectItem value="tenant.stripe_synced">
                    tenant.stripe_synced
                  </SelectItem>
                  <SelectItem value="whatsapp.provisioned">
                    whatsapp.provisioned
                  </SelectItem>
                  <SelectItem value="whatsapp.updated">
                    whatsapp.updated
                  </SelectItem>
                  <SelectItem value="whatsapp.reset">whatsapp.reset</SelectItem>
                  <SelectItem value="whatsapp.templates_synced">
                    whatsapp.templates_synced
                  </SelectItem>
                  <SelectItem value="ai.settings_updated">
                    ai.settings_updated
                  </SelectItem>
                  <SelectItem value="support.test_lead_injected">
                    support.test_lead_injected
                  </SelectItem>
                  <SelectItem value="queue.remediated">
                    queue.remediated
                  </SelectItem>
                  <SelectItem value="cron.triggered">cron.triggered</SelectItem>
                  <SelectItem value="user.rescued">user.rescued</SelectItem>
                  <SelectItem value="kill_switch.updated">
                    kill_switch.updated
                  </SelectItem>
                  <SelectItem value="billing_config.updated">
                    billing_config.updated
                  </SelectItem>
                  <SelectItem value="plan_config.updated">
                    plan_config.updated
                  </SelectItem>
                  <SelectItem value="platform_config.updated">
                    platform_config.updated
                  </SelectItem>
                  <SelectItem value="platform_config.vapid_generated">
                    platform_config.vapid_generated
                  </SelectItem>
                  <SelectItem value="platform_admin.added">
                    platform_admin.added
                  </SelectItem>
                  <SelectItem value="platform_admin.removed">
                    platform_admin.removed
                  </SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={auditAccountFilter || 'all'}
                onValueChange={(v) =>
                  onAuditAccountFilterChange(v === 'all' || !v ? '' : v)
                }
              >
                <SelectTrigger className="w-full sm:w-[200px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('allWorkspaces')}</SelectItem>
                  {tenants.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {auditLogs.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                {t('noAuditLogs')}
              </p>
            ) : (
              <div className="max-h-80 space-y-2 overflow-y-auto pr-1 text-xs">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="border-border space-y-1 rounded-md border p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="outline" className="font-mono">
                        {log.action}
                      </Badge>
                      <span className="text-muted-foreground">
                        {formatDateTime(log.created_at, 'medium')}
                      </span>
                    </div>
                    <p className="text-foreground">
                      {log.operator_email || 'operator'}
                      {log.target_account_id && log.target_account_name && (
                        <>
                          {' '}
                          →{' '}
                          <button
                            type="button"
                            onClick={() => onOpenDrawer(log.target_account_id!)}
                            className="hover:text-primary font-medium underline-offset-2 hover:underline"
                          >
                            {log.target_account_name}
                          </button>
                        </>
                      )}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileCheck2 className="size-4" />
              {t('gdprQueueTitle')}
            </CardTitle>
            <CardDescription>{t('gdprQueueDesc')}</CardDescription>
          </CardHeader>
          <CardContent>
            {deletions.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                {t('gdprQueueEmpty')}
              </p>
            ) : (
              <div className="max-h-80 space-y-2 overflow-y-auto pr-1 text-xs">
                {deletions.map((req) => (
                  <div
                    key={req.id}
                    className="border-border flex flex-wrap items-center justify-between gap-2 rounded-md border p-2.5"
                  >
                    <div className="space-y-0.5">
                      <p className="font-mono font-semibold">
                        {req.confirmation_code}
                      </p>
                      <p className="text-muted-foreground">
                        {req.platform} · {req.platform_user_id} ·{' '}
                        {t('gdprAffectedAccounts', {
                          count: req.affected_accounts,
                        })}
                      </p>
                    </div>
                    <Badge
                      variant={
                        req.status === 'completed' ? 'secondary' : 'destructive'
                      }
                    >
                      {req.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Confirm Global Kill-Switch OFF */}
      <Dialog
        open={Boolean(confirmKillSwitch)}
        onOpenChange={(open) => {
          if (!open) setConfirmKillSwitch(null);
        }}
      >
        <DialogContent className="border-border bg-popover max-w-md p-6">
          <DialogHeader>
            <DialogTitle>{t('confirmKillSwitchTitle')}</DialogTitle>
            <DialogDescription>
              {t('confirmKillSwitchDesc', {
                service: confirmKillSwitch?.label ?? '',
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <Button
              variant="outline"
              onClick={() => setConfirmKillSwitch(null)}
            >
              {t('cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (!confirmKillSwitch) return;
                const key = confirmKillSwitch.key;
                setConfirmKillSwitch(null);
                void onSaveSettings({ [key]: false });
              }}
            >
              {t('confirmPauseBtn')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Revoke Platform Admin */}
      <Dialog
        open={Boolean(confirmRevokeAdmin)}
        onOpenChange={(open) => {
          if (!open) setConfirmRevokeAdmin(null);
        }}
      >
        <DialogContent className="border-border bg-popover max-w-md p-6">
          <DialogHeader>
            <DialogTitle>{t('confirmRevokeAdminTitle')}</DialogTitle>
            <DialogDescription>
              {t('confirmRevokeAdminDesc', {
                email: confirmRevokeAdmin?.email ?? '',
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <Button
              variant="outline"
              onClick={() => setConfirmRevokeAdmin(null)}
            >
              {t('cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (!confirmRevokeAdmin) return;
                const uid = confirmRevokeAdmin.userId;
                setConfirmRevokeAdmin(null);
                void onRemoveAdmin(uid);
              }}
            >
              {t('removeAdminBtn')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
