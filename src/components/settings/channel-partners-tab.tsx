'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Building2,
  Copy,
  ExternalLink,
  Handshake,
  Loader2,
  Plus,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { SettingsPanelHead } from './settings-panel-head';
import { Button } from '@/components/ui/button';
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
import { useAuth } from '@/hooks/use-auth';
import { generatePropertyQrDataUrl } from '@/lib/properties/qr';
import type { ChannelPartner, CpRegistration } from '@/types';

interface RegistrationRow extends CpRegistration {
  partner?: {
    id: string;
    name: string;
    phone: string;
    company_name?: string | null;
  } | null;
  contact?: {
    id: string;
    name?: string | null;
    phone?: string | null;
  } | null;
  property?: {
    id: string;
    title?: string | null;
  } | null;
}

interface PortalResponse {
  slug: string | null;
  cp_protection_days: number;
  partners: ChannelPartner[];
  registrations: RegistrationRow[];
}

export function ChannelPartnersTab() {
  const t = useTranslations('Settings.channelPartners');
  const { account } = useAuth();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery<PortalResponse>({
    queryKey: ['channel-partners'],
    queryFn: async () => {
      const res = await fetch('/api/account/channel-partners');
      if (!res.ok) {
        throw new Error('Failed to load channel partners');
      }
      return res.json() as Promise<PortalResponse>;
    },
  });

  const [slugInput, setSlugInput] = useState('');
  const [protectionDays, setProtectionDays] = useState('45');
  const [savingSettings, setSavingSettings] = useState(false);

  const [cpName, setCpName] = useState('');
  const [cpPhone, setCpPhone] = useState('');
  const [cpCompany, setCpCompany] = useState('');
  const [cpRera, setCpRera] = useState('');
  const [creatingPartner, setCreatingPartner] = useState(false);

  useEffect(() => {
    if (!data) return;
    const timer = setTimeout(() => {
      const suggestedSlug =
        data.slug ??
        (account?.name
          ? account.name
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '')
              .slice(0, 48)
          : '');
      setSlugInput(suggestedSlug);
      setProtectionDays(String(data.cp_protection_days ?? 45));
    }, 0);
    return () => clearTimeout(timer);
  }, [data, account?.name]);

  const savedSlug = data?.slug ?? null;

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const days = parseInt(protectionDays, 10);
      const res = await fetch('/api/account/channel-partners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_settings',
          slug: slugInput.trim().toLowerCase() || null,
          cp_protection_days: Number.isNaN(days) ? 45 : days,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || t('saveSettingsError'));
      }
      toast.success(t('saveSettingsSuccess'));
      void queryClient.invalidateQueries({ queryKey: ['channel-partners'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('saveSettingsError'));
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleCreatePartner(e: React.FormEvent) {
    e.preventDefault();
    setCreatingPartner(true);
    try {
      const res = await fetch('/api/account/channel-partners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_partner',
          name: cpName.trim(),
          phone: cpPhone.trim(),
          company_name: cpCompany.trim() || null,
          rera_id: cpRera.trim() || null,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || t('addPartnerError'));
      }
      toast.success(t('addPartnerSuccess'));
      setCpName('');
      setCpPhone('');
      setCpCompany('');
      setCpRera('');
      void queryClient.invalidateQueries({ queryKey: ['channel-partners'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('addPartnerError'));
    } finally {
      setCreatingPartner(false);
    }
  }

  async function handleTogglePartner(partnerId: string, nextActive: boolean) {
    const res = await fetch('/api/account/channel-partners', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ partnerId, is_active: nextActive }),
    });
    if (!res.ok) {
      toast.error(t('updateError'));
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ['channel-partners'] });
  }

  async function handleStatusChange(
    registrationId: string,
    status: CpRegistration['status']
  ) {
    const res = await fetch('/api/account/channel-partners', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ registrationId, status }),
    });
    if (!res.ok) {
      toast.error(t('updateError'));
      return;
    }
    toast.success(t('statusUpdated'));
    void queryClient.invalidateQueries({ queryKey: ['channel-partners'] });
  }

  function getPortalUrl(slug: string): string {
    if (typeof window === 'undefined') return `/cp/${slug}`;
    return `${window.location.origin}/cp/${slug}`;
  }

  async function handleCopyLink() {
    if (!savedSlug) return;
    await navigator.clipboard.writeText(getPortalUrl(savedSlug));
    toast.success(t('linkCopied'));
  }

  async function handleDownloadQr() {
    if (!savedSlug) return;
    try {
      const url = getPortalUrl(savedSlug);
      const dataUrl = await generatePropertyQrDataUrl(url);
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `cp-portal-${savedSlug}.png`;
      link.click();
    } catch {
      toast.error(t('qrError'));
    }
  }

  const partners = data?.partners ?? [];
  const registrations = data?.registrations ?? [];

  return (
    <div className="space-y-6">
      <SettingsPanelHead title={t('title')} description={t('subtitle')} />

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="text-primary size-6 animate-spin" />
        </div>
      ) : (
        <>
          {/* 1. Public CP Portal Settings */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="text-primary size-4" />
                {t('portalCardTitle')}
              </CardTitle>
              <CardDescription>{t('portalCardDesc')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={handleSaveSettings}
                className="grid gap-4 sm:grid-cols-[1fr_160px_auto] sm:items-end"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="cp-slug" className="text-xs font-medium">
                    {t('slugLabel')}
                  </Label>
                  <div className="flex items-center">
                    <span className="border-input bg-muted text-muted-foreground inline-flex h-9 items-center rounded-l-md border border-r-0 px-2.5 text-xs">
                      /cp/
                    </span>
                    <Input
                      id="cp-slug"
                      value={slugInput}
                      onChange={(e) => setSlugInput(e.target.value)}
                      placeholder="e.g. skyline-realty"
                      className="h-9 rounded-l-none font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="cp-days" className="text-xs font-medium">
                    {t('protectionDaysLabel')}
                  </Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="cp-days"
                      type="number"
                      min="1"
                      max="365"
                      value={protectionDays}
                      onChange={(e) => setProtectionDays(e.target.value)}
                      className="h-9 w-24 text-xs"
                    />
                    <div className="flex flex-wrap gap-1">
                      {['30', '45', '60', '90'].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setProtectionDays(d)}
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                            protectionDays === d
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {d}d
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <Button
                  type="submit"
                  size="sm"
                  disabled={savingSettings}
                  className="h-9"
                >
                  {savingSettings && (
                    <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                  )}
                  {t('savePortalBtn')}
                </Button>
              </form>

              {savedSlug && (
                <div className="border-border/70 bg-muted/30 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs">
                  <span className="text-foreground truncate font-mono">
                    {getPortalUrl(savedSlug)}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleCopyLink()}
                      className="h-7 gap-1.5 text-xs"
                    >
                      <Copy className="size-3" />
                      {t('copyLink')}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleDownloadQr()}
                      className="h-7 gap-1.5 text-xs"
                    >
                      <QrCode className="size-3" />
                      {t('downloadQr')}
                    </Button>
                    <Link
                      href={`/cp/${savedSlug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary inline-flex items-center gap-1 px-1.5 text-xs font-medium hover:underline"
                    >
                      <ExternalLink className="size-3" />
                      {t('openPortal')}
                    </Link>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* 2. Channel Partners Registry */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Handshake className="text-primary size-4" />
                {t('partnersCardTitle')}
              </CardTitle>
              <CardDescription>{t('partnersCardDesc')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={handleCreatePartner}
                className="border-border/60 bg-muted/20 grid gap-2.5 rounded-lg border p-3 sm:grid-cols-4"
              >
                <Input
                  required
                  value={cpName}
                  onChange={(e) => setCpName(e.target.value)}
                  placeholder={t('partnerNamePlaceholder')}
                  className="h-8 text-xs"
                />
                <Input
                  required
                  type="tel"
                  value={cpPhone}
                  onChange={(e) => setCpPhone(e.target.value)}
                  placeholder={t('partnerPhonePlaceholder')}
                  className="h-8 text-xs"
                />
                <Input
                  value={cpCompany}
                  onChange={(e) => setCpCompany(e.target.value)}
                  placeholder={t('partnerCompanyPlaceholder')}
                  className="h-8 text-xs"
                />
                <div className="flex gap-2">
                  <Input
                    value={cpRera}
                    onChange={(e) => setCpRera(e.target.value)}
                    placeholder={t('partnerReraPlaceholder')}
                    className="h-8 flex-1 text-xs"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={creatingPartner}
                    className="h-8 shrink-0 gap-1 px-3 text-xs"
                  >
                    {creatingPartner ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Plus className="size-3" />
                    )}
                    {t('addPartnerBtn')}
                  </Button>
                </div>
              </form>

              {partners.length === 0 ? (
                <p className="text-muted-foreground py-4 text-center text-xs">
                  {t('noPartners')}
                </p>
              ) : (
                <div className="divide-border divide-y rounded-lg border">
                  {partners.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="text-foreground font-semibold">
                          {p.name}
                          {p.company_name && (
                            <span className="text-muted-foreground ml-1.5 font-normal">
                              · {p.company_name}
                            </span>
                          )}
                        </p>
                        <p className="text-muted-foreground font-mono text-[11px]">
                          {p.phone}
                          {p.rera_id ? ` · RERA: ${p.rera_id}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground text-[11px]">
                          {p.is_active ? t('active') : t('paused')}
                        </span>
                        <Switch
                          checked={p.is_active}
                          onCheckedChange={(checked) =>
                            void handleTogglePartner(p.id, checked)
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 3. Protected Lead Registrations */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Building2 className="text-primary size-4" />
                {t('registrationsCardTitle')}
              </CardTitle>
              <CardDescription>{t('registrationsCardDesc')}</CardDescription>
            </CardHeader>
            <CardContent>
              {registrations.length === 0 ? (
                <p className="text-muted-foreground py-4 text-center text-xs">
                  {t('noRegistrations')}
                </p>
              ) : (
                <div className="divide-border divide-y rounded-lg border">
                  {registrations.map((reg) => (
                    <div
                      key={reg.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {reg.contact?.id ? (
                            <Link
                              href={`/contacts?contactId=${reg.contact.id}`}
                              className="text-primary font-semibold hover:underline"
                            >
                              {reg.contact.name || reg.contact.phone}
                            </Link>
                          ) : (
                            <span className="text-foreground font-semibold">
                              Lead
                            </span>
                          )}
                          {reg.property?.title && (
                            <span className="text-muted-foreground">
                              · {reg.property.title}
                            </span>
                          )}
                        </div>
                        <p className="text-muted-foreground text-[11px]">
                          {t('submittedBy', {
                            partner: reg.partner?.name || 'Partner',
                            company: reg.partner?.company_name
                              ? ` (${reg.partner.company_name})`
                              : '',
                            date: new Date(
                              reg.protection_expires_at
                            ).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            }),
                          })}
                        </p>
                      </div>

                      <select
                        value={reg.status}
                        onChange={(e) =>
                          void handleStatusChange(
                            reg.id,
                            e.target.value as CpRegistration['status']
                          )
                        }
                        className="border-input bg-background text-foreground h-8 rounded-md border px-2 text-xs outline-none"
                      >
                        <option value="active">{t('statusActive')}</option>
                        <option value="converted">
                          {t('statusConverted')}
                        </option>
                        <option value="expired">{t('statusExpired')}</option>
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
