'use client';

import { useState, useTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Copy,
  Check,
  Webhook,
  Mail,
  Key,
  Send,
  ExternalLink,
  Loader2,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';

export interface PortalItem {
  name: string;
  slug: string;
  status: 'connected' | 'not_connected' | 'coming_soon';
  keyPrefix?: string;
  lastLeadAt?: string;
  metaPageName?: string;
  defaultTab?: 'webhook' | 'email';
  gmailVerification?: {
    confirmation_url?: string | null;
    confirmation_code?: string | null;
    received_at?: string;
  };
}

interface PortalConnectModalProps {
  portal: PortalItem;
  captureEmail: string;
  inboundDomainConfigured?: boolean;
  accountId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function PortalConnectModal({
  portal,
  captureEmail,
  inboundDomainConfigured = true,
  open,
  onOpenChange,
}: PortalConnectModalProps) {
  const t = useTranslations('Integrations');
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [copiedEmail, setCopiedEmail] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [copiedTokenWebhook, setCopiedTokenWebhook] = useState(false);
  const [copiedAuthHeader, setCopiedAuthHeader] = useState(false);
  const [mintedKey, setMintedKey] = useState<string | null>(null);
  const [keyPrefix, setKeyPrefix] = useState<string | undefined>(
    portal.keyPrefix
  );
  const [generatingKey, setGeneratingKey] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);

  const [activeTab, setActiveTab] = useState<'webhook' | 'email'>(
    portal.defaultTab ?? 'webhook'
  );
  const [origin, setOrigin] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const timer = setTimeout(() => {
        setOrigin(window.location.origin);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setMintedKey(null);
      setKeyPrefix(portal.keyPrefix);
      setActiveTab(portal.defaultTab ?? 'webhook');
    }, 0);
    return () => clearTimeout(timer);
  }, [portal]);

  const sourceQuery =
    portal.slug === 'HousingCom' ? 'Housing.com' : portal.slug;
  const webhookPath = `/api/portal/webhook?source=${encodeURIComponent(
    sourceQuery
  )}`;
  const webhookUrl = origin ? `${origin}${webhookPath}` : webhookPath;
  const fullTokenWebhookUrl = mintedKey
    ? `${webhookUrl}${webhookUrl.includes('?') ? '&' : '?'}token=${encodeURIComponent(mintedKey)}`
    : null;
  const authHeaderValue = `Authorization: Bearer ${mintedKey}`;

  const copyText = async (
    value: string,
    setFlag: (v: boolean) => void,
    successMsg: string,
    failMsg: string
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setFlag(true);
      toast.success(successMsg);
      setTimeout(() => setFlag(false), 2000);
    } catch {
      toast.error(failMsg);
    }
  };

  const handleGenerateKey = async () => {
    setGeneratingKey(true);
    try {
      const res = await fetch('/api/account/portal-connections/key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ portal: portal.slug }),
      });
      const data = await res.json();
      if (!res.ok || !data.apiKey) {
        throw new Error(data.error || t('modal.generateKeyFailed'));
      }
      setMintedKey(data.apiKey);
      setKeyPrefix(data.prefix);
      toast.success(t('modal.generateKeySuccess'));
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('modal.generateKeyFailed')
      );
    } finally {
      setGeneratingKey(false);
    }
  };

  const handleSendTestLead = async () => {
    setSendingTest(true);
    try {
      const res = await fetch('/api/account/portal-connections/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ portal: portal.slug }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || t('modal.testLeadFailed'));
      }
      toast.success(t('modal.testLeadSuccess', { portal: portal.name }));
      startTransition(() => {
        router.refresh();
      });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('modal.testLeadFailed')
      );
    } finally {
      setSendingTest(false);
    }
  };

  const handleSaveConnection = async (connectedStatus: boolean) => {
    try {
      const res = await fetch('/api/account/portal-connections', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          portal: portal.slug,
          connected: connectedStatus,
        }),
      });

      if (!res.ok) {
        throw new Error(t('modal.updateFailed'));
      }

      toast.success(
        connectedStatus
          ? t('modal.markedConnected', { portal: portal.name })
          : t('modal.disconnected', { portal: portal.name })
      );
      startTransition(() => {
        router.refresh();
        onOpenChange(false);
      });
    } catch {
      toast.error(t('modal.updateFailed'));
    }
  };

  const rawInstructions = t.raw(`portals.${portal.slug}.instructions`) as
    string | undefined;
  const instructionsLines =
    typeof rawInstructions === 'string' ? rawInstructions.split('\n') : [];

  const isConnected = portal.status === 'connected';
  const isMetaLeadAds = portal.slug === 'MetaLeadAds';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-border bg-card max-h-[88vh] w-full max-w-[calc(100vw-2rem)] overflow-x-hidden overflow-y-auto p-4 sm:max-w-lg sm:p-6">
        <DialogHeader className="space-y-1">
          <div className="flex items-center gap-2">
            <DialogTitle className="text-foreground text-lg font-bold sm:text-xl">
              {isConnected
                ? t('modal.manageTitle', { portal: portal.name })
                : t('modal.connectTitle', { portal: portal.name })}
            </DialogTitle>
            {isConnected ? (
              <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                {t('ui.statusConnectedShort')}
              </span>
            ) : (
              <span className="border-border bg-muted text-muted-foreground rounded-full border px-2 py-0.5 text-[10px] font-medium">
                {t('ui.statusNotConfiguredShort')}
              </span>
            )}
          </div>
          <DialogDescription className="text-muted-foreground text-xs sm:text-sm">
            {t('modal.description', { portal: portal.name })}
          </DialogDescription>
        </DialogHeader>

        {/* Native Meta Lead Ads OAuth Connect Card */}
        {isMetaLeadAds && (
          <div className="border-primary/20 bg-primary/5 flex flex-col justify-between gap-3 rounded-lg border p-3.5 sm:flex-row sm:items-center">
            <div className="space-y-0.5">
              <p className="text-foreground flex items-center gap-1.5 text-xs font-semibold">
                <Zap className="text-primary size-3.5" />
                {t('modal.metaNativeTitle')}
              </p>
              <p className="text-muted-foreground text-[11px]">
                {portal.metaPageName
                  ? t('modal.metaNativeConnected', {
                      page: portal.metaPageName,
                    })
                  : t('modal.metaNativeDesc')}
              </p>
            </div>
            <a
              href="/api/social/connect?platform=lead_ads"
              className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-md px-3 text-xs font-medium"
            >
              {portal.metaPageName
                ? t('modal.metaReconnectPage')
                : t('modal.metaConnectPage')}
            </a>
          </div>
        )}

        {/* Integration Mode Switcher */}
        {!isMetaLeadAds && (
          <div className="border-border flex border-b text-xs sm:text-sm">
            <button
              type="button"
              onClick={() => setActiveTab('webhook')}
              className={`flex items-center gap-1.5 border-b-2 px-3 py-2 font-medium transition-colors ${
                activeTab === 'webhook'
                  ? 'border-primary text-primary'
                  : 'text-muted-foreground hover:text-foreground border-transparent'
              }`}
            >
              <Webhook className="size-3.5" />
              {t('modal.tabWebhook')}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('email')}
              className={`flex items-center gap-1.5 border-b-2 px-3 py-2 font-medium transition-colors ${
                activeTab === 'email'
                  ? 'border-primary text-primary'
                  : 'text-muted-foreground hover:text-foreground border-transparent'
              }`}
            >
              <Mail className="size-3.5" />
              {t('modal.tabEmail')}
            </button>
          </div>
        )}

        {!isMetaLeadAds && activeTab === 'webhook' && (
          <div className="space-y-4 pt-1">
            {/* Live Webhook URL */}
            <div className="space-y-1.5">
              <Label className="flex items-center justify-between text-xs font-semibold">
                <span>{t('modal.liveWebhookLabel')}</span>
                <span className="text-muted-foreground text-[11px] font-normal">
                  {t('modal.postOrGetHint')}
                </span>
              </Label>
              <div className="bg-muted/70 border-border flex items-center justify-between gap-2 rounded-lg border p-2.5">
                <code className="text-foreground min-w-0 flex-1 font-mono text-xs break-all select-all">
                  {webhookUrl}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    copyText(
                      webhookUrl,
                      setCopiedWebhook,
                      t('modal.copyWebhookSuccess'),
                      t('modal.copyWebhookFailed')
                    )
                  }
                  className="h-8 shrink-0 px-2.5 text-xs"
                >
                  {copiedWebhook ? (
                    <Check className="mr-1.5 size-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="mr-1.5 size-3.5" />
                  )}
                  {copiedWebhook ? t('ui.copied') : t('ui.copy')}
                </Button>
              </div>
            </div>

            {/* Scoped API Key Generator */}
            <div className="border-border bg-muted/40 space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Key className="text-primary size-3.5" />
                  <span>{t('modal.webhookKeyTitle')}</span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleGenerateKey}
                  disabled={generatingKey}
                  className="h-8 text-xs"
                >
                  {generatingKey && (
                    <Loader2 className="mr-1.5 size-3 animate-spin" />
                  )}
                  {keyPrefix
                    ? t('modal.rotateKeyBtn')
                    : t('modal.generateKeyBtn')}
                </Button>
              </div>
              {mintedKey && fullTokenWebhookUrl && (
                <div className="space-y-2">
                  <div className="bg-background border-border space-y-1 rounded-md border p-2">
                    <span className="text-muted-foreground block text-[10px] font-medium uppercase">
                      Full Webhook URL (?token=...)
                    </span>
                    <div className="flex items-center justify-between gap-2">
                      <code className="text-foreground min-w-0 flex-1 font-mono text-[11px] break-all select-all">
                        {fullTokenWebhookUrl}
                      </code>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          copyText(
                            fullTokenWebhookUrl,
                            setCopiedTokenWebhook,
                            t('modal.copyWebhookSuccess'),
                            t('modal.copyWebhookFailed')
                          )
                        }
                        className="h-7 shrink-0 px-2 text-[11px]"
                      >
                        {copiedTokenWebhook ? (
                          <Check className="mr-1 size-3 text-emerald-500" />
                        ) : (
                          <Copy className="mr-1 size-3" />
                        )}
                        {copiedTokenWebhook ? t('ui.copied') : t('ui.copy')}
                      </Button>
                    </div>
                  </div>
                  <div className="bg-background border-border flex items-center justify-between gap-2 rounded-md border p-2">
                    <code className="text-foreground min-w-0 flex-1 font-mono text-[11px] break-all select-all">
                      {authHeaderValue}
                    </code>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        copyText(
                          authHeaderValue,
                          setCopiedAuthHeader,
                          t('modal.copyHeaderSuccess'),
                          t('modal.copyHeaderFailed')
                        )
                      }
                      className="h-7 shrink-0 px-2 text-[11px]"
                    >
                      {copiedAuthHeader ? (
                        <Check className="mr-1 size-3 text-emerald-500" />
                      ) : (
                        <Copy className="mr-1 size-3" />
                      )}
                      {copiedAuthHeader ? t('ui.copied') : t('ui.copy')}
                    </Button>
                  </div>
                </div>
              )}
              <p className="text-muted-foreground text-[11px]">
                {mintedKey
                  ? t('modal.keyRevealedHeaderHint')
                  : keyPrefix
                    ? t('modal.keyExistingHint', { prefix: keyPrefix })
                    : t('modal.keyEmptyHeaderHint')}
              </p>
            </div>
          </div>
        )}

        {!isMetaLeadAds && activeTab === 'email' && (
          <div className="space-y-4 pt-1">
            {inboundDomainConfigured ? (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  {t('ui.captureEmailTitle')}
                </Label>
                <div className="bg-muted/70 border-border flex items-center justify-between gap-2 rounded-lg border p-2.5">
                  <code className="text-foreground min-w-0 flex-1 font-mono text-xs break-all select-all">
                    {captureEmail}
                  </code>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      copyText(
                        captureEmail,
                        setCopiedEmail,
                        t('ui.copyEmailSuccess'),
                        t('ui.copyEmailFailed')
                      )
                    }
                    className="h-8 shrink-0 px-2.5 text-xs"
                  >
                    {copiedEmail ? (
                      <Check className="mr-1.5 size-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="mr-1.5 size-3.5" />
                    )}
                    {copiedEmail ? t('ui.copied') : t('ui.copy')}
                  </Button>
                </div>
                <p className="text-muted-foreground text-[11px]">
                  {t('capture_email.subtitle')}
                </p>
              </div>
            ) : (
              <div className="border-border bg-muted/40 rounded-lg border p-3 text-xs">
                <p className="text-foreground font-medium">
                  {t('ui.statusUnavailable')}
                </p>
                <p className="text-muted-foreground mt-1 text-[11px]">
                  {t('ui.captureEmailUnavailable')}
                </p>
              </div>
            )}

            {inboundDomainConfigured &&
              (portal.gmailVerification?.confirmation_code ||
                portal.gmailVerification?.confirmation_url) && (
                <div className="space-y-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                  <p className="font-semibold">
                    {t('ui.gmailVerificationReady')}
                  </p>
                  {portal.gmailVerification.confirmation_code && (
                    <p className="font-mono">
                      {t('ui.gmailCodeLabel', {
                        code: portal.gmailVerification.confirmation_code,
                      })}
                    </p>
                  )}
                  {portal.gmailVerification.confirmation_url && (
                    <a
                      href={portal.gmailVerification.confirmation_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold underline"
                    >
                      {t('ui.confirmGmailLink')}
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
              )}
          </div>
        )}

        {/* Portal Setup Instructions */}
        <div className="space-y-2 pt-2">
          <h4 className="text-foreground text-xs font-semibold">
            {t('modal.setupInstructions')}
          </h4>
          <div className="bg-muted/40 border-border space-y-2 rounded-lg border p-3">
            {instructionsLines.length > 0 ? (
              instructionsLines.map((line, idx) => (
                <p
                  key={idx}
                  className="text-muted-foreground text-xs leading-relaxed"
                >
                  {line}
                </p>
              ))
            ) : (
              <p className="text-muted-foreground text-xs">
                {t('modal.instructionsFallback', { portal: portal.name })}
              </p>
            )}
          </div>
        </div>

        <DialogFooter className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleSendTestLead}
            disabled={sendingTest || isPending}
            className="w-full text-xs sm:w-auto"
          >
            {sendingTest ? (
              <Loader2 className="mr-1.5 size-3.5 animate-spin" />
            ) : (
              <Send className="mr-1.5 size-3.5" />
            )}
            {sendingTest ? t('modal.sendingTestLead') : t('modal.sendTestLead')}
          </Button>

          <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="w-full text-xs sm:w-auto"
            >
              {t('modal.cancel')}
            </Button>

            {isConnected ? (
              <>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => handleSaveConnection(false)}
                  disabled={isPending}
                  className="w-full text-xs sm:w-auto"
                >
                  {isPending ? t('modal.disconnecting') : t('modal.disconnect')}
                </Button>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={() => handleSaveConnection(true)}
                  disabled={isPending}
                  className="w-full text-xs sm:w-auto"
                >
                  {isPending ? t('modal.saving') : t('modal.saveConfig')}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => handleSaveConnection(true)}
                disabled={isPending}
                className="w-full text-xs sm:w-auto"
              >
                {isPending ? t('modal.connecting') : t('modal.markConnected')}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
