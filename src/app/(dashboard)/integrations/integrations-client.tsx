'use client';

import { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { GatedButton } from '@/components/ui/gated-button';
import {
  Copy,
  Check,
  ExternalLink,
  Home,
  Mail,
  MessageCircle,
  Webhook,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import { Instagram } from '@/components/social/icons';
import {
  PortalConnectModal,
  type PortalItem,
} from '@/components/integrations/portal-connect-modal';
import { PageSelectDialog } from '@/components/social/page-select-dialog';
import Link from 'next/link';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/page-header';
import { PageBannerIllustration } from '@/components/visuals';

export interface PortalConfig extends PortalItem {
  icon: string;
  test_lead: boolean;
  isNative?: boolean;
  link?: string;
}

interface IntegrationsClientProps {
  accountId: string;
  captureEmail: string;
  inboundDomainConfigured: boolean;
  gmailVerification?: {
    confirmation_url?: string | null;
    confirmation_code?: string | null;
    received_at?: string;
  };
  portals: PortalConfig[];
  canManage: boolean;
  role: string;
}

export function IntegrationsClient({
  accountId,
  captureEmail,
  inboundDomainConfigured,
  gmailVerification,
  portals,
  canManage,
  role,
}: IntegrationsClientProps) {
  const t = useTranslations('Integrations');
  const router = useRouter();
  const searchParams = useSearchParams();
  const [copied, setCopied] = useState(false);
  const [selectedPortal, setSelectedPortal] = useState<PortalConfig | null>(
    null
  );
  const [pageSelectOpen, setPageSelectOpen] = useState(false);

  useEffect(() => {
    const connected = searchParams.get('connected');
    const error = searchParams.get('error');
    const socialError = searchParams.get('social_error');
    const selectPage = searchParams.get('select_page');

    if (selectPage === '1') {
      const timer = setTimeout(() => {
        setPageSelectOpen(true);
      }, 0);
      router.replace('/integrations');
      return () => clearTimeout(timer);
    }

    if (connected === 'MetaLeadAds') {
      toast.success(t('ui.metaLeadAdsConnected'));
      router.replace('/integrations');
    } else if (socialError) {
      const knownErrors = new Set([
        'social_account_limit_reached',
        'plan_upgrade_required',
        'forbidden',
        'meta_app_not_configured',
        'trial_expired',
      ]);
      toast.error(
        knownErrors.has(socialError)
          ? t(`ui.socialErrors.${socialError}`)
          : t('ui.oauthFailed', { error: socialError })
      );
      router.replace('/integrations');
    } else if (error) {
      const knownOAuthErrors = new Set([
        'no_page_found',
        'token_exchange_failed',
        'oauth_cancelled',
        'invalid_state',
        'leadgen_subscribe_failed',
        'db_save_failed',
        'forbidden',
        'unexpected_error',
      ]);
      toast.error(
        knownOAuthErrors.has(error)
          ? t(`ui.oauthErrors.${error}`)
          : t('ui.oauthFailed', { error })
      );
      router.replace('/integrations');
    }
  }, [searchParams, router, t]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(captureEmail);
      setCopied(true);
      toast.success(t('ui.copyEmailSuccess'));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t('ui.copyEmailFailed'));
    }
  };

  const renderIcon = (iconName: string) => {
    switch (iconName) {
      case 'Home':
        return <Home className="size-6" />;
      case 'Mail':
        return <Mail className="size-6" />;
      case 'MessageCircle':
        return <MessageCircle className="size-6" />;
      case 'Webhook':
        return <Webhook className="size-6" />;
      case 'Layers':
        return <Layers className="size-6" />;
      case 'Instagram':
        return <Instagram className="size-6" />;
      default:
        return <Home className="size-6" />;
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      {/* Intro & Actions */}
      <PageHeader subtitle={t('ui.subtitle')} />

      {/* Read-Only Notice for Non-Admins */}
      {!canManage && (
        <div className="border-border bg-muted/50 text-muted-foreground flex items-center gap-3 rounded-xl border p-4 text-xs sm:text-sm">
          <ShieldAlert className="size-4 shrink-0 text-amber-500" />
          <span>{t('ui.readOnlyNotice', { role })}</span>
        </div>
      )}

      {/* Universal Capture Email Hero Card */}
      <div className="bg-primary/5 border-primary/20 flex flex-col gap-4 rounded-xl border-2 p-5 shadow-xs md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <h2 className="text-primary text-base font-semibold sm:text-lg">
              {t('ui.captureEmailTitle')}
            </h2>
            {inboundDomainConfigured ? (
              <span className="text-muted-foreground font-mono text-xs">
                {t('ui.directEmailIngestion')}
              </span>
            ) : (
              <span className="border-border bg-muted text-muted-foreground w-fit rounded-full border px-2.5 py-0.5 text-[10px] font-medium tracking-wider uppercase">
                {t('ui.statusUnavailable')}
              </span>
            )}
          </div>

          {inboundDomainConfigured ? (
            <>
              <p className="text-muted-foreground mb-4 text-xs sm:text-sm">
                {t('capture_email.subtitle')}
              </p>
              <div className="bg-background border-border flex flex-col justify-between gap-3 rounded-lg border p-3 sm:flex-row sm:items-center">
                <code className="text-foreground font-mono text-xs font-medium break-all select-all sm:text-sm">
                  {captureEmail}
                </code>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleCopy}
                  className="min-h-[44px] shrink-0 text-xs sm:h-8 sm:min-h-0"
                >
                  {copied ? (
                    <Check className="mr-1.5 size-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="mr-1.5 size-3.5" />
                  )}
                  {copied ? t('ui.copied') : t('ui.copy')}
                </Button>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground text-xs sm:text-sm">
              {t('ui.captureEmailUnavailable')}
            </p>
          )}

          {inboundDomainConfigured &&
            (gmailVerification?.confirmation_code ||
              gmailVerification?.confirmation_url) && (
              <div className="mt-3 flex flex-col justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-xs sm:flex-row sm:items-center">
                <div className="text-emerald-700 dark:text-emerald-300">
                  <span className="font-semibold">
                    {t('ui.gmailVerificationReady')}
                  </span>
                  {gmailVerification.confirmation_code && (
                    <span className="ml-2 font-mono">
                      {t('ui.gmailCodeLabel', {
                        code: gmailVerification.confirmation_code,
                      })}
                    </span>
                  )}
                </div>
                {gmailVerification.confirmation_url && (
                  <a
                    href={gmailVerification.confirmation_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-700 underline dark:text-emerald-300"
                  >
                    {t('ui.confirmGmailLink')}
                    <ExternalLink className="size-3" />
                  </a>
                )}
              </div>
            )}
        </div>
        <PageBannerIllustration
          variant="universal-email"
          className="hidden h-20 w-44 shrink-0 md:block"
        />
      </div>

      {/* Portal Cards Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {portals.map((portal) => {
          const isConnected = portal.status === 'connected';
          const isComingSoon = portal.status === 'coming_soon';

          return (
            <div
              key={portal.slug}
              className="bg-card border-border flex flex-col justify-between rounded-xl border p-5 shadow-xs transition-shadow hover:shadow-sm"
            >
              <div>
                <div className="mb-4 flex items-start justify-between">
                  <div className="bg-primary/10 text-primary flex h-12 w-12 items-center justify-center rounded-lg">
                    {renderIcon(portal.icon)}
                  </div>
                  <div>
                    {isConnected && (
                      <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-emerald-600 uppercase dark:text-emerald-400">
                        {t('ui.statusConnected')}
                      </span>
                    )}
                    {portal.status === 'not_connected' && portal.test_lead && (
                      <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-medium tracking-wider text-emerald-600 uppercase dark:text-emerald-400">
                        {t('ui.statusTestVerified')}
                      </span>
                    )}
                    {portal.status === 'not_connected' && !portal.test_lead && (
                      <span className="bg-muted text-muted-foreground border-border rounded-full border px-2.5 py-0.5 text-[10px] font-medium tracking-wider uppercase">
                        {t('ui.statusNotConfigured')}
                      </span>
                    )}
                    {isComingSoon && (
                      <span className="border-primary/20 bg-primary/10 text-primary rounded-full border px-2.5 py-0.5 text-[10px] font-medium tracking-wider uppercase">
                        {t('ui.statusComingSoon')}
                      </span>
                    )}
                  </div>
                </div>

                <h3 className="text-foreground mb-1 text-base font-semibold">
                  {portal.name}
                </h3>

                <div className="mb-4 min-h-[20px]">
                  {portal.test_lead ? (
                    <span className="flex items-center text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      <Check className="mr-1 size-3.5" />
                      {t('ui.testLeadReceived')}
                    </span>
                  ) : (
                    <span className="text-muted-foreground text-[11px]">
                      {isComingSoon
                        ? t('ui.descComingSoon')
                        : isConnected
                          ? portal.metaPageName
                            ? t('ui.descConnectedPage', {
                                page: portal.metaPageName,
                              })
                            : t('ui.descConnected')
                          : t('ui.descAvailable')}
                    </span>
                  )}
                </div>
              </div>

              <div className="pt-2">
                {portal.link ? (
                  <Link href={portal.link} className="block w-full">
                    <Button
                      variant="outline"
                      className="min-h-[44px] w-full text-xs sm:min-h-9"
                    >
                      {isConnected ? t('ui.manage') : t('ui.setup')}
                      <ExternalLink className="ml-2 size-3.5" />
                    </Button>
                  </Link>
                ) : isComingSoon ? (
                  <Button
                    variant="outline"
                    className="min-h-[44px] w-full text-xs sm:min-h-9"
                    disabled
                  >
                    {t('ui.statusComingSoon')}
                  </Button>
                ) : portal.isNative ? (
                  <Link href="/settings?tab=whatsapp" className="block w-full">
                    <Button
                      variant="outline"
                      className="min-h-[44px] w-full text-xs sm:min-h-9"
                    >
                      {t('ui.manage')}
                      <ExternalLink className="ml-2 size-3.5" />
                    </Button>
                  </Link>
                ) : !canManage ? (
                  <GatedButton
                    canAct={false}
                    reasonText={t('ui.adminRequired')}
                    wrapperClassName="w-full"
                    variant="outline"
                    className="min-h-[44px] w-full text-xs sm:min-h-9"
                  >
                    {t('ui.configure')}
                  </GatedButton>
                ) : isConnected ? (
                  <Button
                    variant="outline"
                    className="min-h-[44px] w-full text-xs sm:min-h-9"
                    onClick={() => setSelectedPortal(portal)}
                  >
                    {t('ui.configureArrow')}
                  </Button>
                ) : (
                  <Button
                    variant="default"
                    className="min-h-[44px] w-full text-xs sm:min-h-9"
                    onClick={() => setSelectedPortal(portal)}
                  >
                    {t('ui.addConfigureArrow')}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Configuration Dialog */}
      {selectedPortal && (
        <PortalConnectModal
          portal={selectedPortal}
          captureEmail={captureEmail}
          inboundDomainConfigured={inboundDomainConfigured}
          accountId={accountId}
          open={!!selectedPortal}
          onOpenChange={(open) => {
            if (!open) setSelectedPortal(null);
          }}
        />
      )}

      {/* Multi-Page Selection Dialog for Meta Lead Ads */}
      <PageSelectDialog
        open={pageSelectOpen}
        onOpenChange={setPageSelectOpen}
        onConnected={() => {
          toast.success(t('ui.metaLeadAdsConnected'));
          router.refresh();
        }}
      />
    </div>
  );
}
