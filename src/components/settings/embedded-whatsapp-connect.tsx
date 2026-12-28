'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Unplug,
  XCircle,
  Zap,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { loadFacebookSdk } from '@/lib/whatsapp/fb-sdk';
import { OnboardingIllustration } from '@/components/visuals';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type ConnectionStatus = 'connected' | 'disconnected' | 'unknown';

interface ConnectedPhoneInfo {
  verified_name?: string | null;
  display_phone_number?: string | null;
}

export interface EmbeddedWhatsAppStatus {
  configured: boolean;
  connected: boolean;
  verifiedName?: string | null;
  displayPhone?: string | null;
}

/**
 * Tenant-facing Meta Embedded Signup card & human-friendly connection
 * status view. Used in both Settings → WhatsApp and Step 2 of the
 * signup onboarding wizard.
 */
export function EmbeddedWhatsAppConnect({
  compact = false,
  onStatusChange,
}: {
  compact?: boolean;
  onStatusChange?: (status: EmbeddedWhatsAppStatus) => void;
}) {
  const t = useTranslations('Settings.whatsapp');
  const supabase = createClient();
  const {
    user,
    accountId,
    loading: authLoading,
    profileLoading,
    canEditSettings,
  } = useAuth();

  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(false);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('unknown');
  const [phoneInfo, setPhoneInfo] = useState<ConnectedPhoneInfo | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [wabaWarning, setWabaWarning] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectStep, setConnectStep] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const loadedAccountIdRef = useRef<string | null>(null);
  const onStatusChangeRef = useRef(onStatusChange);
  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

  const fetchStatus = useCallback(
    async (acctId: string) => {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from('whatsapp_config')
          .select('id, phone_number_id, status')
          .eq('account_id', acctId)
          .maybeSingle();

        if (error) {
          console.error('[EmbeddedWhatsAppConnect] row load error:', error);
        }

        if (!data) {
          setConfigured(false);
          setConnectionStatus('disconnected');
          setPhoneInfo(null);
          setStatusMessage('');
          setWabaWarning(null);
          onStatusChangeRef.current?.({
            configured: false,
            connected: false,
          });
          return;
        }

        setConfigured(true);
        const res = await fetch('/api/whatsapp/config', { method: 'GET' });
        const payload = await res.json().catch(() => ({}));

        if (payload.connected) {
          const nextInfo: ConnectedPhoneInfo | null =
            payload.phone_info ?? null;
          setConnectionStatus('connected');
          setPhoneInfo(nextInfo);
          setStatusMessage('');
          if (payload.waba_subscription?.checked) {
            if (payload.waba_subscription.error) {
              setWabaWarning(payload.waba_subscription.error);
            } else if (payload.waba_subscription.subscribed === false) {
              setWabaWarning(t('wabaNotSubscribed'));
            } else {
              setWabaWarning(null);
            }
          } else {
            setWabaWarning(null);
          }
          onStatusChangeRef.current?.({
            configured: true,
            connected: true,
            verifiedName: nextInfo?.verified_name ?? null,
            displayPhone: nextInfo?.display_phone_number ?? null,
          });
        } else {
          setConnectionStatus('disconnected');
          setPhoneInfo(null);
          setWabaWarning(null);
          const isAuthTokenError =
            payload.needs_reset ||
            payload.reason === 'token_corrupted' ||
            payload.meta?.code === 190;
          setStatusMessage(
            isAuthTokenError
              ? t('reconnectRequiredDesc')
              : payload.message || t('notConnectedDesc')
          );
          onStatusChangeRef.current?.({
            configured: true,
            connected: false,
          });
        }
      } catch (err) {
        console.error('[EmbeddedWhatsAppConnect] fetchStatus error:', err);
        setConnectionStatus('disconnected');
        onStatusChangeRef.current?.({
          configured: false,
          connected: false,
        });
      } finally {
        setLoading(false);
      }
    },
    [supabase, t]
  );

  useEffect(() => {
    if (authLoading || profileLoading) return;
    if (!user || !accountId) {
      loadedAccountIdRef.current = null;
      const timer = setTimeout(() => {
        setLoading(false);
      }, 0);
      return () => clearTimeout(timer);
    }
    if (loadedAccountIdRef.current === accountId) return;
    const timer = setTimeout(() => {
      loadedAccountIdRef.current = accountId;
      void fetchStatus(accountId);
    }, 0);
    return () => clearTimeout(timer);
  }, [authLoading, profileLoading, user, accountId, fetchStatus]);

  async function handleConnectWhatsApp() {
    let appId = process.env.NEXT_PUBLIC_META_APP_ID?.trim() || '';
    let configId = process.env.NEXT_PUBLIC_META_ES_CONFIG_ID?.trim() || '';

    try {
      const statusRes = await fetch('/api/platform/status', {
        cache: 'no-store',
      });
      if (statusRes.ok) {
        const statusData = (await statusRes.json()) as {
          public_config?: {
            meta_app_id?: string | null;
            meta_es_config_id?: string | null;
          };
        };
        if (statusData.public_config?.meta_app_id) {
          appId = statusData.public_config.meta_app_id;
        }
        if (statusData.public_config?.meta_es_config_id) {
          configId = statusData.public_config.meta_es_config_id;
        }
      }
    } catch {
      // Fall back to build-time NEXT_PUBLIC_* vars if status fetch fails
    }

    if (!appId || !configId) {
      toast.error(t('embeddedSignupUnavailable'));
      return;
    }

    setConnecting(true);
    setConnectStep(t('stepExchange'));
    setConnectError(null);

    try {
      await loadFacebookSdk(appId);

      if (!window.FB) {
        throw new Error(t('embeddedSignupUnavailable'));
      }

      let sessionData: {
        phone_number_id?: string;
        waba_id?: string;
        business_id?: string;
        event?: string;
      } | null = null;
      let authCode: string | null = null;
      let completed = false;

      const triggerServerExchange = async (
        code: string,
        session: {
          phone_number_id: string;
          waba_id: string;
          business_id?: string;
        }
      ) => {
        if (completed) return;
        completed = true;
        setConnectStep(t('stepExchange'));

        try {
          const res = await fetch('/api/whatsapp/embedded-signup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              code,
              phone_number_id: session.phone_number_id,
              waba_id: session.waba_id,
              business_id: session.business_id,
            }),
          });

          const data = await res.json();
          if (!res.ok || !data.success) {
            throw new Error(data.error || t('connectionTestFailed'));
          }

          toast.success(t('embeddedSignupSuccess'));
          if (data.templates_sync?.synced) {
            const syncedTotal = data.templates_sync.total ?? 0;
            const startersSubmitted =
              data.templates_sync.starters_submitted ?? 0;
            if (startersSubmitted > 0) {
              toast.info(
                t('embeddedSignupStartersProvisioned', {
                  count: startersSubmitted,
                })
              );
            } else if (syncedTotal > 0) {
              toast.info(
                t('embeddedSignupTemplatesSynced', { count: syncedTotal })
              );
            }
          }
          setConnecting(false);
          setConnectStep(null);
          if (accountId) {
            void fetchStatus(accountId);
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          setConnectError(msg);
          toast.error(t('embeddedSignupFailed', { error: msg }));
          setConnecting(false);
          setConnectStep(null);
        }
      };

      const tryFinalizeSignup = () => {
        if (!authCode || !sessionData) return;

        if (sessionData.phone_number_id && sessionData.waba_id) {
          window.removeEventListener('message', messageListener);
          void triggerServerExchange(authCode, {
            phone_number_id: sessionData.phone_number_id,
            waba_id: sessionData.waba_id,
            business_id: sessionData.business_id,
          });
        } else if (sessionData.event === 'FINISH_ONLY_WABA') {
          window.removeEventListener('message', messageListener);
          const msg = t('finishOnlyWabaError');
          setConnectError(msg);
          toast.error(t('embeddedSignupFailed', { error: msg }));
          setConnecting(false);
          setConnectStep(null);
        }
      };

      const messageListener = (event: MessageEvent) => {
        if (
          event.origin !== 'https://www.facebook.com' &&
          event.origin !== 'https://web.facebook.com'
        ) {
          return;
        }

        try {
          const data =
            typeof event.data === 'string'
              ? JSON.parse(event.data)
              : event.data;
          if (data && data.type === 'WA_EMBEDDED_SIGNUP') {
            if (
              (data.event === 'FINISH' ||
                data.event === 'FINISH_ONLY_WABA' ||
                data.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING') &&
              data.data
            ) {
              sessionData = {
                phone_number_id: data.data.phone_number_id,
                waba_id:
                  data.data.waba_id || data.data.messaging_account_ids?.[0],
                business_id: data.data.business_id,
                event: data.event,
              };

              tryFinalizeSignup();
            } else if (data.event === 'CANCEL' || data.event === 'ERROR') {
              if (data.event === 'ERROR') {
                const errMsg =
                  data.data?.error_message || t('connectionTestFailed');
                setConnectError(errMsg);
                toast.error(t('embeddedSignupFailed', { error: errMsg }));
              }
              setConnecting(false);
              setConnectStep(null);
              window.removeEventListener('message', messageListener);
            }
          }
        } catch {
          // Ignore unrelated window messages
        }
      };

      window.addEventListener('message', messageListener);

      window.FB.login(
        (response: { authResponse?: { code?: string } }) => {
          if (response.authResponse?.code) {
            authCode = response.authResponse.code;
            tryFinalizeSignup();
          } else {
            setConnecting(false);
            setConnectStep(null);
            window.removeEventListener('message', messageListener);
          }
        },
        {
          config_id: configId,
          response_type: 'code',
          override_default_response_type: true,
          extras: {
            setup: {},
            featureType: '',
            sessionInfoVersion: '3',
          },
        }
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setConnectError(msg);
      toast.error(t('embeddedSignupFailed', { error: msg }));
      setConnecting(false);
      setConnectStep(null);
    }
  }

  async function handleDisconnect() {
    setDisconnecting(true);
    try {
      const res = await fetch('/api/whatsapp/config', { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || t('resetFailed'));
        return;
      }
      toast.success(t('disconnectedDone'));
      setDisconnectOpen(false);
      setConfigured(false);
      setConnectionStatus('disconnected');
      setPhoneInfo(null);
      setStatusMessage('');
      setWabaWarning(null);
      onStatusChangeRef.current?.({
        configured: false,
        connected: false,
      });
    } catch {
      toast.error(t('resetFailed'));
    } finally {
      setDisconnecting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 className="text-primary size-6 animate-spin" />
      </div>
    );
  }

  const isConnected = connectionStatus === 'connected';

  return (
    <div className="space-y-4">
      {/* Human-friendly Connection Status Card */}
      <Alert className="bg-card border-border">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isConnected ? (
              <CheckCircle2 className="text-primary size-4" />
            ) : (
              <XCircle className="size-4 text-red-500" />
            )}
            <AlertTitle className="text-foreground mb-0">
              {isConnected
                ? phoneInfo?.verified_name
                  ? t('connectedTo', { name: phoneInfo.verified_name })
                  : t('credentialsValid')
                : t('notConnected')}
            </AlertTitle>
          </div>
          {!compact && configured && canEditSettings && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDisconnectOpen(true)}
              className="text-muted-foreground hover:text-destructive h-7 px-2 text-xs"
            >
              <Unplug className="mr-1.5 size-3.5" />
              {t('disconnect')}
            </Button>
          )}
        </div>
        <AlertDescription className="text-muted-foreground mt-1">
          {isConnected
            ? phoneInfo?.display_phone_number
              ? t('connectedPhoneSummary', {
                  phone: phoneInfo.display_phone_number,
                })
              : t('connectedGeneric')
            : statusMessage || t('embeddedNotConnectedDesc')}
        </AlertDescription>
      </Alert>

      {isConnected && wabaWarning && (
        <Alert className="border-amber-500/30 bg-amber-500/10">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" />
            <div className="space-y-1">
              <AlertTitle className="text-foreground mb-0 text-sm">
                {t('wabaSubscriptionWarningTitle')}
              </AlertTitle>
              <AlertDescription className="text-muted-foreground text-xs">
                {wabaWarning}
              </AlertDescription>
            </div>
          </div>
        </Alert>
      )}

      {/* Meta Embedded Signup CTA */}
      {canEditSettings && (
        <Card className="from-card border-emerald-600/30 bg-gradient-to-br to-emerald-950/10 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Zap className="size-5" />
              </div>
              <div>
                <CardTitle className="text-foreground text-base sm:text-lg">
                  {isConnected ? t('reconnectWhatsApp') : t('connectWhatsApp')}
                </CardTitle>
                <CardDescription className="text-muted-foreground text-xs sm:text-sm">
                  {t('connectWhatsAppDesc')}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 flex-1 space-y-4">
              {connectError && (
                <Alert className="border-destructive/30 bg-destructive/10">
                  <div className="flex items-start gap-2.5">
                    <XCircle className="text-destructive mt-0.5 size-4 shrink-0" />
                    <div className="text-destructive flex-1 text-xs">
                      {connectError}
                    </div>
                  </div>
                </Alert>
              )}

              {connecting ? (
                <div className="text-foreground flex items-center gap-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm">
                  <Loader2 className="size-4 animate-spin text-emerald-500" />
                  <span className="font-medium">
                    {connectStep || t('connectingWhatsApp')}
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    onClick={handleConnectWhatsApp}
                    className="min-h-[44px] bg-emerald-600 font-medium text-white hover:bg-emerald-700"
                  >
                    <Zap className="mr-1.5 size-4" />
                    {isConnected
                      ? t('reconnectWhatsApp')
                      : t('connectWhatsApp')}
                  </Button>
                  {connectError && (
                    <Button
                      variant="outline"
                      onClick={handleConnectWhatsApp}
                      className="border-border text-foreground hover:bg-muted min-h-[44px]"
                    >
                      <RotateCcw className="mr-1.5 size-4" />
                      {t('retryConnection')}
                    </Button>
                  )}
                </div>
              )}
            </div>
            <OnboardingIllustration
              variant="whatsapp-connect"
              className="hidden h-28 w-44 shrink-0 md:block"
            />
          </CardContent>
        </Card>
      )}

      {/* Disconnect Confirmation Dialog (@base-ui/react) */}
      <Dialog open={disconnectOpen} onOpenChange={setDisconnectOpen}>
        <DialogContent className="border-border bg-popover max-w-md p-6">
          <DialogHeader>
            <DialogTitle>{t('disconnectTitle')}</DialogTitle>
            <DialogDescription>{t('resetConfirm')}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <Button
              variant="outline"
              onClick={() => setDisconnectOpen(false)}
              disabled={disconnecting}
            >
              {t('cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={handleDisconnect}
              disabled={disconnecting}
            >
              {disconnecting && (
                <Loader2 className="mr-2 size-4 animate-spin" />
              )}
              {t('disconnect')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
