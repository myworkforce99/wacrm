'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Bell,
  Building2,
  KeyRound,
  Loader2,
  Mail,
  MessageSquare,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  Trash2,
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { formatDateTime } from '@/lib/date';
import type {
  PlatformConfigView,
  PlatformSecretKeyName,
  PlatformSecretStatusItem,
} from './types';

interface PlatformSetupTabProps {
  config: PlatformConfigView | null;
  loading: boolean;
  saving: boolean;
  generatingVapid: boolean;
  onRefresh: () => void;
  onSave: (payload: Record<string, unknown>) => Promise<boolean>;
  onGenerateVapid: () => Promise<void>;
}

function SecretSourceBadge({
  status,
  t,
}: {
  status: PlatformSecretStatusItem | undefined;
  t: ReturnType<typeof useTranslations<'SuperAdmin'>>;
}) {
  if (!status?.configured) {
    return (
      <Badge variant="outline" className="text-[10px]">
        {t('secretSourceNone')}
      </Badge>
    );
  }
  return (
    <Badge
      variant={status.source === 'db' ? 'default' : 'secondary'}
      className="font-mono text-[10px]"
    >
      {status.source === 'db' ? t('secretSourceDb') : t('secretSourceEnv')}
      {status.masked ? ` · ${status.masked}` : ''}
    </Badge>
  );
}

export function PlatformSetupTab({
  config,
  loading,
  saving,
  generatingVapid,
  onRefresh,
  onSave,
  onGenerateVapid,
}: PlatformSetupTabProps) {
  const t = useTranslations('SuperAdmin');

  const [lastUpdatedSync, setLastUpdatedSync] = useState<string | null>(
    () => config?.updated_at ?? null
  );
  const [branding, setBranding] = useState(
    () =>
      config?.branding ?? {
        app_name: '',
        app_short_name: '',
        app_domain: '',
        legal_entity: '',
        support_email: '',
        privacy_email: '',
        legal_email: '',
        company_address: '',
        support_phone: '',
        legal_jurisdiction: '',
      }
  );
  const [metaAppId, setMetaAppId] = useState(() => config?.meta_app_id ?? '');
  const [metaEsConfigId, setMetaEsConfigId] = useState(
    () => config?.meta_es_config_id ?? ''
  );
  const [metaSocialConfigId, setMetaSocialConfigId] = useState(
    () => config?.meta_social_config_id ?? ''
  );
  const [dryRun, setDryRun] = useState<boolean>(
    () => config?.effective.whatsapp_templates_dry_run ?? false
  );
  const [inboundEmailDomain, setInboundEmailDomain] = useState(
    () => config?.inbound_email_domain ?? ''
  );
  const [vapidPublicKey, setVapidPublicKey] = useState(
    () => config?.vapid_public_key ?? ''
  );
  const [allowedInviteHosts, setAllowedInviteHosts] = useState(
    () => config?.allowed_invite_hosts ?? ''
  );

  // Secret input buffers (always start empty; blank means keep existing)
  const [metaAppSecret, setMetaAppSecret] = useState('');
  const [metaLeadsVerifyToken, setMetaLeadsVerifyToken] = useState('');
  const [inboundWebhookSecret, setInboundWebhookSecret] = useState('');
  const [vapidPrivateKey, setVapidPrivateKey] = useState('');
  const [hydratedOnce, setHydratedOnce] = useState(() => Boolean(config));

  if (config && (!hydratedOnce || config.updated_at !== lastUpdatedSync)) {
    setHydratedOnce(true);
    setLastUpdatedSync(config.updated_at);
    setBranding(config.branding);
    setMetaAppId(config.meta_app_id);
    setMetaEsConfigId(config.meta_es_config_id);
    setMetaSocialConfigId(config.meta_social_config_id);
    setDryRun(config.effective.whatsapp_templates_dry_run);
    setInboundEmailDomain(config.inbound_email_domain);
    setVapidPublicKey(config.vapid_public_key);
    setAllowedInviteHosts(config.allowed_invite_hosts);
  }

  const handleClearSecret = async (key: PlatformSecretKeyName) => {
    await onSave({ clear_secrets: [key] });
  };

  if (loading && !config) {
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
            {t('platformSetupTitle')}
          </h2>
          <p className="text-muted-foreground text-xs">
            {t('platformSetupDesc')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {config?.updated_at && (
            <span className="text-muted-foreground text-xs">
              {formatDateTime(config.updated_at, 'medium')}
            </span>
          )}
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
      </div>

      {config && !config.encryption_key_configured && (
        <div className="border-destructive/40 bg-destructive/10 text-destructive rounded-lg border px-4 py-3 text-xs dark:text-red-400">
          {t('encryptionKeyMissingWarning')}
        </div>
      )}

      {/* 1. White-Label Branding & Legal Identity */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="text-primary size-4" />
            {t('brandingCardTitle')}
          </CardTitle>
          <CardDescription>{t('brandingCardDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                [
                  'app_name',
                  t('brandAppNameLabel'),
                  config?.effective_branding.appName,
                ],
                [
                  'app_short_name',
                  t('brandShortNameLabel'),
                  config?.effective_branding.appShortName,
                ],
                [
                  'app_domain',
                  t('brandDomainLabel'),
                  config?.effective_branding.appDomain,
                ],
                [
                  'legal_entity',
                  t('brandLegalEntityLabel'),
                  config?.effective_branding.legalEntity,
                ],
                [
                  'support_email',
                  t('brandSupportEmailLabel'),
                  config?.effective_branding.supportEmail,
                ],
                [
                  'privacy_email',
                  t('brandPrivacyEmailLabel'),
                  config?.effective_branding.privacyEmail,
                ],
                [
                  'legal_email',
                  t('brandLegalEmailLabel'),
                  config?.effective_branding.legalEmail,
                ],
                [
                  'support_phone',
                  t('brandSupportPhoneLabel'),
                  config?.effective_branding.supportPhone,
                ],
                [
                  'legal_jurisdiction',
                  t('brandJurisdictionLabel'),
                  config?.effective_branding.legalJurisdiction,
                ],
              ] as const
            ).map(([key, label, fallback]) => (
              <div key={key} className="space-y-1.5">
                <Label className="text-xs">{label}</Label>
                <Input
                  value={branding[key]}
                  onChange={(e) =>
                    setBranding((prev) => ({ ...prev, [key]: e.target.value }))
                  }
                  placeholder={
                    key === 'support_phone'
                      ? fallback && !fallback.includes('@')
                        ? fallback
                        : '+91 98765 43210'
                      : fallback || ''
                  }
                />
              </div>
            ))}
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
              <Label className="text-xs">{t('brandAddressLabel')}</Label>
              <Input
                value={branding.company_address}
                onChange={(e) =>
                  setBranding((prev) => ({
                    ...prev,
                    company_address: e.target.value,
                  }))
                }
                placeholder={config?.effective_branding.companyAddress || ''}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button disabled={saving} onClick={() => void onSave({ branding })}>
              {saving ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : (
                <Save className="mr-1.5 size-4" />
              )}
              {t('saveBrandingBtn')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 2. Meta App, WhatsApp & Social OAuth */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquare className="text-primary size-4" />
            {t('metaCardTitle')}
          </CardTitle>
          <CardDescription>{t('metaCardDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">{t('metaAppIdLabel')}</Label>
              <Input
                value={metaAppId}
                onChange={(e) => setMetaAppId(e.target.value)}
                placeholder={
                  config?.effective.meta_app_id || 'e.g. 123456789012345'
                }
                className="font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t('metaEsConfigIdLabel')}</Label>
              <Input
                value={metaEsConfigId}
                onChange={(e) => setMetaEsConfigId(e.target.value)}
                placeholder={
                  config?.effective.meta_es_config_id ||
                  'Embedded Signup config ID'
                }
                className="font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t('metaSocialConfigIdLabel')}</Label>
              <Input
                value={metaSocialConfigId}
                onChange={(e) => setMetaSocialConfigId(e.target.value)}
                placeholder={
                  config?.effective.meta_social_config_id ||
                  'Facebook Login for Business config ID'
                }
                className="font-mono text-xs"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">{t('metaAppSecretLabel')}</Label>
                <SecretSourceBadge
                  status={config?.secrets.meta_app_secret}
                  t={t}
                />
              </div>
              <div className="flex gap-2">
                <Input
                  type="password"
                  value={metaAppSecret}
                  onChange={(e) => setMetaAppSecret(e.target.value)}
                  placeholder={
                    config?.secrets.meta_app_secret?.configured
                      ? t('storedLeaveBlank')
                      : t('enterSecretPlaceholder')
                  }
                  className="font-mono text-xs"
                />
                {config?.secrets.meta_app_secret?.source === 'db' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    title={t('clearDbOverride')}
                    disabled={saving}
                    onClick={() => void handleClearSecret('meta_app_secret')}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">
                  {t('metaLeadsVerifyTokenLabel')}
                </Label>
                <SecretSourceBadge
                  status={config?.secrets.meta_leads_verify_token}
                  t={t}
                />
              </div>
              <div className="flex gap-2">
                <Input
                  type="password"
                  value={metaLeadsVerifyToken}
                  onChange={(e) => setMetaLeadsVerifyToken(e.target.value)}
                  placeholder={
                    config?.secrets.meta_leads_verify_token?.configured
                      ? t('storedLeaveBlank')
                      : t('enterSecretPlaceholder')
                  }
                  className="font-mono text-xs"
                />
                {config?.secrets.meta_leads_verify_token?.source === 'db' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    title={t('clearDbOverride')}
                    disabled={saving}
                    onClick={() =>
                      void handleClearSecret('meta_leads_verify_token')
                    }
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="border-border flex items-center justify-between gap-3 rounded-lg border p-3">
            <div>
              <p className="text-foreground text-sm font-medium">
                {t('waDryRunLabel')}
              </p>
              <p className="text-muted-foreground text-xs">
                {t('waDryRunDesc')}
              </p>
            </div>
            <Switch
              checked={dryRun}
              onCheckedChange={setDryRun}
              aria-label={t('waDryRunLabel')}
            />
          </div>

          <div className="flex justify-end">
            <Button
              disabled={saving}
              onClick={async () => {
                const ok = await onSave({
                  meta_app_id: metaAppId || null,
                  meta_es_config_id: metaEsConfigId || null,
                  meta_social_config_id: metaSocialConfigId || null,
                  whatsapp_templates_dry_run: dryRun,
                  ...(metaAppSecret.trim() || metaLeadsVerifyToken.trim()
                    ? {
                        secrets: {
                          ...(metaAppSecret.trim()
                            ? { meta_app_secret: metaAppSecret.trim() }
                            : {}),
                          ...(metaLeadsVerifyToken.trim()
                            ? {
                                meta_leads_verify_token:
                                  metaLeadsVerifyToken.trim(),
                              }
                            : {}),
                        },
                      }
                    : {}),
                });
                if (ok) {
                  setMetaAppSecret('');
                  setMetaLeadsVerifyToken('');
                }
              }}
            >
              {saving ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : (
                <Save className="mr-1.5 size-4" />
              )}
              {t('saveMetaBtn')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 3. Inbound Email, Web Push (VAPID) & Invite Host Security */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="text-primary size-4" />
              {t('inboundEmailCardTitle')}
            </CardTitle>
            <CardDescription>{t('inboundEmailCardDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">{t('inboundEmailDomainLabel')}</Label>
              <Input
                value={inboundEmailDomain}
                onChange={(e) => setInboundEmailDomain(e.target.value)}
                placeholder={
                  config?.effective.inbound_email_domain ||
                  'capture.example.com'
                }
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">
                  {t('inboundEmailSecretLabel')}
                </Label>
                <SecretSourceBadge
                  status={config?.secrets.inbound_email_webhook_secret}
                  t={t}
                />
              </div>
              <div className="flex gap-2">
                <Input
                  type="password"
                  value={inboundWebhookSecret}
                  onChange={(e) => setInboundWebhookSecret(e.target.value)}
                  placeholder={
                    config?.secrets.inbound_email_webhook_secret?.configured
                      ? t('storedLeaveBlank')
                      : t('enterSecretPlaceholder')
                  }
                  className="font-mono text-xs"
                />
                {config?.secrets.inbound_email_webhook_secret?.source ===
                  'db' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    title={t('clearDbOverride')}
                    disabled={saving}
                    onClick={() =>
                      void handleClearSecret('inbound_email_webhook_secret')
                    }
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                disabled={saving}
                onClick={async () => {
                  const ok = await onSave({
                    inbound_email_domain: inboundEmailDomain || null,
                    ...(inboundWebhookSecret.trim()
                      ? {
                          secrets: {
                            inbound_email_webhook_secret:
                              inboundWebhookSecret.trim(),
                          },
                        }
                      : {}),
                  });
                  if (ok) setInboundWebhookSecret('');
                }}
              >
                {saving ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : (
                  <Save className="mr-1.5 size-4" />
                )}
                {t('saveInboundEmailBtn')}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="text-primary size-4" />
              {t('vapidCardTitle')}
            </CardTitle>
            <CardDescription>{t('vapidCardDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">{t('vapidPublicKeyLabel')}</Label>
              <Input
                value={vapidPublicKey}
                onChange={(e) => setVapidPublicKey(e.target.value)}
                placeholder={config?.effective.vapid_public_key || 'BEl62i...'}
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">{t('vapidPrivateKeyLabel')}</Label>
                <SecretSourceBadge
                  status={config?.secrets.vapid_private_key}
                  t={t}
                />
              </div>
              <div className="flex gap-2">
                <Input
                  type="password"
                  value={vapidPrivateKey}
                  onChange={(e) => setVapidPrivateKey(e.target.value)}
                  placeholder={
                    config?.secrets.vapid_private_key?.configured
                      ? t('storedLeaveBlank')
                      : t('enterSecretPlaceholder')
                  }
                  className="font-mono text-xs"
                />
                {config?.secrets.vapid_private_key?.source === 'db' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    title={t('clearDbOverride')}
                    disabled={saving}
                    onClick={() => void handleClearSecret('vapid_private_key')}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={generatingVapid || saving}
                onClick={() => void onGenerateVapid()}
              >
                {generatingVapid ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : (
                  <Sparkles className="mr-1.5 size-4" />
                )}
                {t('generateVapidBtn')}
              </Button>
              <Button
                disabled={saving}
                onClick={async () => {
                  const ok = await onSave({
                    vapid_public_key: vapidPublicKey || null,
                    ...(vapidPrivateKey.trim()
                      ? {
                          secrets: {
                            vapid_private_key: vapidPrivateKey.trim(),
                          },
                        }
                      : {}),
                  });
                  if (ok) setVapidPrivateKey('');
                }}
              >
                {saving ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : (
                  <Save className="mr-1.5 size-4" />
                )}
                {t('saveVapidBtn')}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 4. Invite Host Allow-List */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Shield className="text-primary size-4" />
            {t('inviteHostsCardTitle')}
          </CardTitle>
          <CardDescription>{t('inviteHostsCardDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="min-w-[260px] flex-1 space-y-1.5">
            <Label className="text-xs">{t('inviteHostsLabel')}</Label>
            <Input
              value={allowedInviteHosts}
              onChange={(e) => setAllowedInviteHosts(e.target.value)}
              placeholder={
                config?.effective.allowed_invite_hosts ||
                'crm.example.com,staging.example.com'
              }
              className="font-mono text-xs"
            />
          </div>
          <Button
            disabled={saving}
            onClick={() =>
              void onSave({
                allowed_invite_hosts: allowedInviteHosts || null,
              })
            }
          >
            {saving ? (
              <Loader2 className="mr-1.5 size-4 animate-spin" />
            ) : (
              <KeyRound className="mr-1.5 size-4" />
            )}
            {t('saveHostsBtn')}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
