'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import {
  AlertTriangle,
  Building2,
  Download,
  Globe2,
  Loader2,
  Sparkles,
  Trash2,
  UserCog,
} from 'lucide-react';

import { useAuth } from '@/hooks/use-auth';
import { CURRENCIES } from '@/lib/currency';
import { RERA_PORTAL_PRESETS } from '@/lib/constants/real-estate';
import {
  extractWorkspaceSettings,
  WORKSPACE_TIMEZONES,
} from '@/lib/workspace/branding';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import { SettingsPanelHead } from './settings-panel-head';

export function WorkspacePanel() {
  const t = useTranslations('Settings.workspace');
  const { account, defaultCurrency, canEditSettings, isOwner, refreshProfile } =
    useAuth();

  const [name, setName] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [logoUrl, setLogoUrl] = useState('');
  const [reraNo, setReraNo] = useState('');
  const [reraPortalUrl, setReraPortalUrl] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [installingPresets, setInstallingPresets] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmName, setConfirmName] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTarget, setTransferTarget] = useState('');
  const [transferMembers, setTransferMembers] = useState<
    Array<{
      user_id: string;
      full_name: string | null;
      email: string | null;
      role: string;
    }>
  >([]);
  const [loadingTransferMembers, setLoadingTransferMembers] = useState(false);
  const [transferring, setTransferring] = useState(false);

  const openTransferModal = async () => {
    setTransferOpen(true);
    setTransferTarget('');
    setLoadingTransferMembers(true);
    try {
      const res = await fetch('/api/account/members');
      if (res.ok) {
        const json = (await res.json()) as {
          members?: Array<{
            user_id: string;
            full_name: string | null;
            email: string | null;
            role?: string;
            account_role?: string;
          }>;
        };
        const eligible = (json.members ?? [])
          .map((m) => ({
            user_id: m.user_id,
            full_name: m.full_name,
            email: m.email,
            role: m.role ?? m.account_role ?? 'member',
          }))
          .filter((m) => m.role !== 'owner' && m.role !== 'viewer');
        setTransferMembers(eligible);
      }
    } catch {
      toast.error(t('transferFailed'));
    } finally {
      setLoadingTransferMembers(false);
    }
  };

  const handleTransferOwnership = async () => {
    if (!transferTarget) return;
    setTransferring(true);
    try {
      const res = await fetch('/api/account/transfer-ownership', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newOwnerUserId: transferTarget }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || t('transferFailed'));
      }
      toast.success(t('transferSuccess'));
      setTransferOpen(false);
      await refreshProfile();
      window.location.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('transferFailed'));
      setTransferring(false);
    }
  };

  useEffect(() => {
    if (!account) return;
    const ws = extractWorkspaceSettings(account.settings);
    setName(account.name || '');
    setTimezone(ws.timezone);
    setCurrency(account.default_currency || defaultCurrency);
    setLogoUrl(ws.logo_url || '');
    setReraNo(ws.rera_registration_no || '');
    setReraPortalUrl(ws.rera_portal_url || '');
    setBusinessAddress(ws.business_address || '');
  }, [account, defaultCurrency]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditSettings || !account) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      toast.error(t('nameRequired'));
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          default_currency: currency,
          settings: {
            timezone,
            logo_url: logoUrl.trim() || null,
            rera_registration_no: reraNo.trim() || null,
            rera_portal_url: reraPortalUrl.trim() || null,
            business_address: businessAddress.trim() || null,
          },
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || t('saveFailed'));
      }
      await refreshProfile();
      toast.success(t('saveSuccess'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleInstallPresets = async () => {
    if (!canEditSettings) return;
    setInstallingPresets(true);
    try {
      const res = await fetch('/api/account/install-presets', {
        method: 'POST',
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        counts?: {
          tags: number;
          custom_fields: number;
          quick_replies: number;
          automations: number;
          lost_reasons: number;
        };
      } | null;
      if (!res.ok || !body?.ok) {
        throw new Error(body?.error || 'Failed to install missing presets');
      }
      await refreshProfile();
      const c = body.counts;
      toast.success(
        c
          ? `Presets synced: ${c.tags} tags, ${c.quick_replies} quick replies, ${c.automations} automations, ${c.lost_reasons} lost reasons.`
          : 'Missing default presets installed.'
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to install missing presets'
      );
    } finally {
      setInstallingPresets(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await fetch('/api/account/export', { cache: 'no-store' });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error || t('exportFailed'));
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `workspace-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(t('exportSuccess'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('exportFailed'));
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteWorkspace = async () => {
    if (!isOwner || !account) return;
    if (confirmName.trim() !== account.name.trim()) {
      toast.error(t('deleteMismatch'));
      return;
    }
    setDeleting(true);
    try {
      const res = await fetch('/api/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmName: confirmName.trim() }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || t('deleteFailed'));
      }
      const supabase = createClient();
      await supabase.auth.signOut();
      toast.success(t('deleteSuccess'));
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = '/login';
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('deleteFailed'));
      setDeleting(false);
    }
  };

  return (
    <section className="animate-in fade-in-50 max-w-3xl space-y-6 duration-200">
      <SettingsPanelHead title={t('title')} description={t('description')} />

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="text-primary size-4" />
              {t('brandingTitle')}
            </CardTitle>
            <CardDescription>{t('brandingDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="ws-name">{t('workspaceName')}</Label>
              <Input
                id="ws-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!canEditSettings || saving}
                maxLength={80}
                required
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="ws-rera">{t('reraNumber')}</Label>
                <Input
                  id="ws-rera"
                  value={reraNo}
                  onChange={(e) => setReraNo(e.target.value)}
                  placeholder="PRM/KA/RERA/..."
                  disabled={!canEditSettings || saving}
                  maxLength={120}
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="ws-logo">{t('logoUrl')}</Label>
                <Input
                  id="ws-logo"
                  type="url"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://..."
                  disabled={!canEditSettings || saving}
                />
              </div>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="ws-rera-portal">State RERA Portal URL</Label>
              <Input
                id="ws-rera-portal"
                type="url"
                value={reraPortalUrl}
                onChange={(e) => setReraPortalUrl(e.target.value)}
                placeholder="https://rera.gov.in"
                disabled={!canEditSettings || saving}
                maxLength={240}
              />
              {canEditSettings && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {RERA_PORTAL_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setReraPortalUrl(preset.url)}
                      className="border-border bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground rounded-md border px-2 py-0.5 text-[11px] transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-muted-foreground text-[11px]">
                Available in quick replies via{' '}
                <code className="font-mono">{'{{rera_portal_url}}'}</code>.
              </p>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="ws-address">{t('businessAddress')}</Label>
              <Input
                id="ws-address"
                value={businessAddress}
                onChange={(e) => setBusinessAddress(e.target.value)}
                placeholder={t('businessAddressPlaceholder')}
                disabled={!canEditSettings || saving}
                maxLength={240}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Globe2 className="text-primary size-4" />
              {t('regionalTitle')}
            </CardTitle>
            <CardDescription>{t('regionalDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="ws-timezone">{t('timezone')}</Label>
              <Select
                value={timezone}
                onValueChange={(v) => v && setTimezone(v)}
                disabled={!canEditSettings || saving}
              >
                <SelectTrigger id="ws-timezone" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WORKSPACE_TIMEZONES.map((tz) => (
                    <SelectItem key={tz.value} value={tz.value}>
                      {tz.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="ws-currency">{t('currency')}</Label>
              <Select
                value={currency}
                onValueChange={(v) => v && setCurrency(v)}
                disabled={!canEditSettings || saving}
              >
                <SelectTrigger id="ws-currency" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code} — {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {canEditSettings && (
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  {t('saving')}
                </>
              ) : (
                t('saveChanges')
              )}
            </Button>
          </div>
        )}
      </form>

      {/* Default Real Estate Presets Recovery (Admin+) */}
      {canEditSettings && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="text-primary size-4" />
              Default Real Estate Presets
            </CardTitle>
            <CardDescription>
              Safely install any missing starter tags, interactive quick
              replies, cost-sheet templates, visit automations, and lost
              reasons. Existing customizations are never overwritten.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleInstallPresets()}
              disabled={installingPresets}
              className="gap-2"
            >
              {installingPresets ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Sparkles className="size-4" />
              )}
              {installingPresets
                ? 'Installing presets…'
                : 'Install Missing Default Presets'}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Data Portability / Export */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Download className="text-primary size-4" />
            {t('exportTitle')}
          </CardTitle>
          <CardDescription>{t('exportDesc')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            type="button"
            variant="outline"
            onClick={handleExport}
            disabled={exporting || !canEditSettings}
            className="gap-2"
          >
            {exporting ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Download className="size-4" />
            )}
            {exporting ? t('exporting') : t('exportButton')}
          </Button>
        </CardContent>
      </Card>

      {/* Owner-Only Danger Zone */}
      {isOwner && (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="text-destructive flex items-center gap-2 text-base">
              <AlertTriangle className="size-4" />
              {t('dangerZoneTitle')}
            </CardTitle>
            <CardDescription>{t('dangerZoneDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => void openTransferModal()}
              className="gap-2"
            >
              <UserCog className="size-4" />
              {t('transferButton')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setConfirmName('');
                setDeleteOpen(true);
              }}
              className="gap-2"
            >
              <Trash2 className="size-4" />
              {t('deleteWorkspaceButton')}
            </Button>
          </CardContent>
        </Card>
      )}

      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent className="w-full max-w-[95vw] sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCog className="text-primary size-5" />
              {t('transferModalTitle')}
            </DialogTitle>
            <DialogDescription className="pt-2 text-sm">
              {t('transferModalDesc')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <Label htmlFor="transfer-member-select" className="text-xs">
              {t('transferSelectLabel')}
            </Label>
            {loadingTransferMembers ? (
              <div className="flex items-center gap-2 py-2 text-xs">
                <Loader2 className="size-4 animate-spin" />
              </div>
            ) : transferMembers.length === 0 ? (
              <p className="text-muted-foreground text-xs">
                {t('transferNoMembers')}
              </p>
            ) : (
              <Select
                value={transferTarget}
                onValueChange={(v) => v && setTransferTarget(v)}
              >
                <SelectTrigger id="transfer-member-select" className="w-full">
                  <SelectValue placeholder={t('transferSelectPlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  {transferMembers.map((m) => (
                    <SelectItem key={m.user_id} value={m.user_id}>
                      {(m.full_name || m.email || m.user_id) + ` (${m.role})`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setTransferOpen(false)}
              disabled={transferring}
            >
              {t('cancel')}
            </Button>
            <Button
              type="button"
              onClick={() => void handleTransferOwnership()}
              disabled={transferring || !transferTarget}
              className="gap-2"
            >
              {transferring ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <UserCog className="size-4" />
              )}
              {t('transferConfirmButton')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="w-full max-w-[95vw] sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-destructive flex items-center gap-2">
              <Trash2 className="size-5" />
              {t('deleteModalTitle')}
            </DialogTitle>
            <DialogDescription className="pt-2 text-sm">
              {t('deleteModalDesc', { name: account?.name ?? '' })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <Label htmlFor="delete-confirm-name" className="text-xs">
              {t('deleteConfirmLabel', { name: account?.name ?? '' })}
            </Label>
            <Input
              id="delete-confirm-name"
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              placeholder={account?.name ?? ''}
              disabled={deleting}
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteOpen(false)}
              disabled={deleting}
            >
              {t('cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDeleteWorkspace}
              disabled={
                deleting ||
                !account ||
                confirmName.trim() !== account.name.trim()
              }
              className="gap-2"
            >
              {deleting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Trash2 className="size-4" />
              )}
              {t('confirmDeleteButton')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
