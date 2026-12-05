'use client';

import { useTranslations } from 'next-intl';
import { CheckCircle2, Loader2, Trash2, XCircle, Zap } from 'lucide-react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { TenantItem, WhatsAppDetailsResponse } from './types';

interface WhatsAppOpsTabProps {
  tenants: TenantItem[];
  selectedWaAccountId: string;
  onSelectAccount: (accountId: string) => void;
  waDetails: WhatsAppDetailsResponse | null;
  waLoading: boolean;
  waProbing: boolean;
  waSaving: boolean;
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
}

export function WhatsAppOpsTab({
  tenants,
  selectedWaAccountId,
  onSelectAccount,
  waDetails,
  waLoading,
  waProbing,
  waSaving,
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
}: WhatsAppOpsTabProps) {
  const t = useTranslations('SuperAdmin');

  return (
    <div className="space-y-4">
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
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {waDetails?.configured ? (
                  <Button
                    variant="outline"
                    onClick={onDeleteWhatsApp}
                    disabled={waSaving}
                    className="text-destructive"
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
                      {waDetails.config?.registered_at || '—'}
                    </p>
                    <p>
                      <strong>{t('waSubscribedAtLabel')}:</strong>{' '}
                      {waDetails.config?.subscribed_apps_at || '—'}
                    </p>
                    {waDetails.config?.last_registration_error && (
                      <p className="text-destructive">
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
                        <ul className="text-destructive space-y-1 pt-1">
                          {waDetails.probe.errors?.map((err, i) => (
                            <li key={i}>• {err}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
