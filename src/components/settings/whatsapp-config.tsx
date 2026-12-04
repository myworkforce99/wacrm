'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { toast } from 'sonner';
import Link from 'next/link';
import {
  Eye,
  EyeOff,
  Copy,
  CheckCircle2,
  XCircle,
  Loader2,
  ExternalLink,
  Zap,
  AlertTriangle,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { useTranslations } from 'next-intl';
import { loadFacebookSdk } from '@/lib/whatsapp/fb-sdk';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Switch } from '@/components/ui/switch';
import { SettingsPanelHead } from './settings-panel-head';
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '@/components/ui/accordion';
import type { WhatsAppConfig as WhatsAppConfigType } from '@/types';

const MASKED_TOKEN = '••••••••••••••••';

type ConnectionStatus = 'connected' | 'disconnected' | 'unknown';
type ResetReason = 'token_corrupted' | 'meta_api_error' | null;

// Meta ids are decimal digit strings — mirrors the server-side check in
// POST /api/whatsapp/config so the obvious paste mistakes get a named
// field before a round-trip.
const META_ID_RE = /^\d+$/;

// `meta` object the config route attaches to every failed Meta call
// (issue #505): what a user quotes to Meta support.
type MetaErrorMeta = {
  code: number | null;
  subcode: number | null;
  fbtrace_id: string | null;
  step: string;
  field?: string | null;
  message?: string | null;
};
type MetaFailure = { message: string; meta: MetaErrorMeta | null };
type WabaSubscription = {
  checked: boolean;
  subscribed: boolean | null;
  app_id_match: boolean | null;
  error?: string;
};

export function WhatsAppConfig() {
  const t = useTranslations('Settings.whatsapp');
  const supabase = createClient();
  // After multi-user, whatsapp_config is one-row-per-account, not
  // one-row-per-user. We pull `accountId` straight off the auth
  // context and key every read off it — so a teammate who just
  // joined an account sees the inviter's saved config without
  // having to re-enter anything.
  const {
    user,
    accountId,
    loading: authLoading,
    profileLoading,
    canEditSettings,
  } = useAuth();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [config, setConfig] = useState<WhatsAppConfigType | null>(null);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('unknown');
  const [resetReason, setResetReason] = useState<ResetReason>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  // Structured details of the last failed Meta call (health check or
  // save) — rendered as small muted text under the actionable message.
  const [statusMeta, setStatusMeta] = useState<MetaErrorMeta | null>(null);
  const [saveFailure, setSaveFailure] = useState<MetaFailure | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectStep, setConnectStep] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [wabaSubscription, setWabaSubscription] =
    useState<WabaSubscription | null>(null);
  // Guards against re-hydrating the form when the load effect below
  // re-runs for reasons unrelated to actually switching accounts —
  // e.g. Supabase's onAuthStateChange fires a token refresh (new
  // `user` object, profileLoading flips true/false) when the browser
  // tab regains focus. Without this, that churn calls fetchConfig()
  // again and overwrites whatever the user typed but hadn't saved yet.
  const loadedAccountIdRef = useRef<string | null>(null);

  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [verifyToken, setVerifyToken] = useState('');
  const [pin, setPin] = useState('');
  const [tokenEdited, setTokenEdited] = useState(false);

  // Inbound-media mirror (issue #466). Unlike everything else on this
  // page it is NOT part of handleSave: that path insists on re-entering
  // the access token so it can re-verify with Meta, which is a silly
  // toll to pay for flipping a boolean. The switch writes straight to
  // the row instead — RLS (migration 017) restricts whatsapp_config
  // UPDATE to admins, hence the canEditSettings gate below; without it
  // a viewer's toggle would match zero rows and appear to work.
  const [mirrorMedia, setMirrorMedia] = useState(true);
  const [savingMirror, setSavingMirror] = useState(false);

  // True once /register has succeeded on Meta's side (timestamp set
  // in the row). When false, the saved config is metadata-only and
  // Meta will silently drop every inbound event — that's the
  // multi-number bug that prompted this work.
  const isRegistered = Boolean(config?.registered_at);
  const lastRegistrationError = config?.last_registration_error ?? null;

  const [verifyingRegistration, setVerifyingRegistration] = useState(false);
  type RegistrationProbe = {
    live: boolean;
    checks: Record<string, boolean | null>;
    errors?: string[];
    last_registration_error?: string | null;
    registered_at?: string | null;
    subscribed_apps_at?: string | null;
  };
  const [registrationProbe, setRegistrationProbe] =
    useState<RegistrationProbe | null>(null);

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/whatsapp/webhook`
      : '';

  const fetchConfig = useCallback(
    async (acctId: string) => {
      setLoading(true);
      try {
        // Load form values from Supabase (shows what's in DB).
        // Switched from `user_id` (which would only match the row's
        // original author) to `account_id` so every member of the
        // account sees the same saved configuration. UNIQUE(account_id)
        // on the table guarantees the .maybeSingle() return type
        // remains accurate.
        const { data, error } = await supabase
          .from('whatsapp_config')
          .select('*')
          .eq('account_id', acctId)
          .maybeSingle();

        if (error) {
          console.error('Failed to load config row:', error);
        }

        if (data) {
          setConfig(data);
          setPhoneNumberId(data.phone_number_id || '');
          setWabaId(data.waba_id || '');
          setAccessToken(MASKED_TOKEN);
          setVerifyToken('');
          setPin('');
          setTokenEdited(false);
          // Undefined on a row read before migration 039 — treat that as
          // on, matching the webhook's own default.
          setMirrorMedia(data.mirror_inbound_media !== false);
        } else {
          setConfig(null);
          setPhoneNumberId('');
          setWabaId('');
          setAccessToken('');
          setVerifyToken('');
          setPin('');
          setTokenEdited(false);
          setMirrorMedia(true);
        }
        // Clear any stale probe result when reloading the row.
        setRegistrationProbe(null);

        // Then verify health via the API (decrypts token + pings Meta)
        if (data) {
          try {
            const res = await fetch('/api/whatsapp/config', { method: 'GET' });
            const payload = await res.json();

            if (payload.connected) {
              setConnectionStatus('connected');
              setResetReason(null);
              setStatusMessage('');
              setStatusMeta(null);
              setWabaSubscription(payload.waba_subscription ?? null);
            } else {
              setConnectionStatus('disconnected');
              setResetReason(
                payload.needs_reset
                  ? 'token_corrupted'
                  : payload.reason === 'meta_api_error'
                    ? 'meta_api_error'
                    : null
              );
              setStatusMessage(payload.message || '');
              setStatusMeta(payload.meta ?? null);
              setWabaSubscription(null);
            }
          } catch (err) {
            console.error('Health check failed:', err);
            setConnectionStatus('disconnected');
          }
        } else {
          setConnectionStatus('disconnected');
          setResetReason(null);
          setStatusMessage('');
          setStatusMeta(null);
          setWabaSubscription(null);
        }
      } catch (err) {
        console.error('fetchConfig error:', err);
        toast.error(t('loadFailed'));
      } finally {
        setLoading(false);
      }
    },
    [supabase, t]
  );

  useEffect(() => {
    // Need both the auth session (`!authLoading`) AND the profile
    // (`!profileLoading`, which carries `accountId`). Without the
    // second guard, the effect would fire with `accountId === null`
    // for the first render window and bail without ever retrying
    // once the profile arrives.
    if (authLoading || profileLoading) return;
    if (!user || !accountId) {
      loadedAccountIdRef.current = null;
      setLoading(false);
      return;
    }
    if (loadedAccountIdRef.current === accountId) return;
    loadedAccountIdRef.current = accountId;
    fetchConfig(accountId);
  }, [authLoading, profileLoading, user, accountId, fetchConfig]);

  async function handleConnectWhatsApp() {
    const appId = process.env.NEXT_PUBLIC_META_APP_ID?.trim();
    const configId = process.env.NEXT_PUBLIC_META_ES_CONFIG_ID?.trim();

    if (!appId || !configId) {
      toast.error(
        'Meta Embedded Signup configuration is not set (NEXT_PUBLIC_META_APP_ID or NEXT_PUBLIC_META_ES_CONFIG_ID)'
      );
      return;
    }

    setConnecting(true);
    setConnectStep(t('stepExchange'));
    setConnectError(null);

    try {
      await loadFacebookSdk(appId);

      if (!window.FB) {
        throw new Error('Facebook SDK could not be initialized');
      }

      let sessionData: {
        phone_number_id?: string;
        waba_id?: string;
        business_id?: string;
        event?: string;
      } | null = null;
      let authCode: string | null = null;
      let completed = false;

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
          const msg =
            'WhatsApp Business Account was connected, but no phone number was selected or added. Please complete phone number setup or enter your Phone Number ID manually below.';
          setConnectError(msg);
          toast.error(t('embeddedSignupFailed', { error: msg }));
          setConnecting(false);
          setConnectStep(null);
        }
      };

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
            throw new Error(data.error || 'Connection failed');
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
            void fetchConfig(accountId);
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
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
                  data.data?.error_message ||
                  'Meta Embedded Signup reported an error';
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

  async function handleToggleMirrorMedia(next: boolean) {
    if (!config || !accountId || savingMirror) return;
    // Optimistic — the switch should feel instant; a failure rolls it
    // back rather than leaving the UI ahead of the row.
    const previous = mirrorMedia;
    setMirrorMedia(next);
    setSavingMirror(true);
    try {
      const { error } = await supabase
        .from('whatsapp_config')
        .update({ mirror_inbound_media: next })
        .eq('account_id', accountId);
      if (error) throw new Error(error.message);
      setConfig({ ...config, mirror_inbound_media: next });
      toast.success(t('mirrorInboundSaved'));
    } catch (error) {
      console.error('Failed to update media retention setting:', error);
      setMirrorMedia(previous);
      toast.error(t('mirrorInboundSaveFailed'));
    } finally {
      setSavingMirror(false);
    }
  }

  async function handleSave() {
    if (!phoneNumberId.trim()) {
      toast.error(t('phoneNumberIdRequired'));
      return;
    }
    if (!META_ID_RE.test(phoneNumberId.trim())) {
      toast.error(t('phoneNumberIdNotNumeric'));
      return;
    }
    if (wabaId.trim() && !META_ID_RE.test(wabaId.trim())) {
      toast.error(t('wabaIdNotNumeric'));
      return;
    }
    if (!config && (!accessToken.trim() || !tokenEdited)) {
      toast.error(t('accessTokenRequired'));
      return;
    }

    try {
      setSaving(true);

      // Always POST through the API — it verifies with Meta and encrypts
      // the access_token server-side with ENCRYPTION_KEY. Skipping this
      // and writing direct to Supabase stores the token in plaintext,
      // which then fails decryption on every subsequent health check.
      const payload: Record<string, unknown> = {
        phone_number_id: phoneNumberId.trim(),
        waba_id: wabaId.trim() || null,
        verify_token: verifyToken.trim() || null,
        // Optional — only sent when the user filled it in. The server
        // requires it on first save or when changing numbers; for a
        // simple token rotation, leaving it blank skips re-register.
        pin: pin.trim() || null,
      };

      if (tokenEdited && accessToken !== MASKED_TOKEN && accessToken.trim()) {
        payload.access_token = accessToken.trim();
      } else if (config) {
        // Existing config — reuse stored encrypted token by decrypting on the
        // server. But our POST handler requires an access_token to verify
        // with Meta. If the user didn't change the token, we need to signal
        // that. Simplest: require token re-entry if they're updating.
        toast.error(t('reenterAccessToken'));
        setSaving(false);
        return;
      }

      const res = await fetch('/api/whatsapp/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        // The route names the failing step and which field to check
        // (issue #505). Keep the details on screen — a toast is too
        // short-lived to copy a trace id out of.
        setSaveFailure({
          message: data.error || t('saveFailed'),
          meta: data.meta ?? null,
        });
        toast.error(data.error || t('saveFailed'), { duration: 10000 });
        setSaving(false);
        return;
      }
      setSaveFailure(null);

      // The route now returns a structured outcome:
      //   * registered=true   → number is live, events will flow
      //   * registered=false  → credentials saved but /register
      //                         failed; UI shows the specific error
      //                         and a retry path. registration_error
      //                         is human-readable from Meta.
      if (data.registered === false && data.registration_error) {
        setSaveFailure({
          message: `Saved, but Meta couldn't register the number: ${data.registration_error}`,
          meta: data.meta ?? null,
        });
        toast.error(
          t('savedButRegistrationFailed', { error: data.registration_error }),
          { duration: 12000 }
        );
      } else if (data.registration_skipped) {
        // Credentials saved + verified, but /register was skipped
        // because no PIN was supplied (e.g. a Meta test number).
        // Don't claim the number is "Live" — point at the
        // Registration status banner instead.
        toast.success(t('savedRegistrationSkipped'), { duration: 10000 });
        setPin('');
      } else {
        toast.success(
          data.phone_info?.verified_name
            ? t('liveWithName', { name: data.phone_info.verified_name })
            : t('connectedGeneric')
        );
        // Clear the PIN so subsequent saves don't accidentally
        // re-register (which would void the active subscription if
        // the PIN became stale).
        setPin('');
      }

      if (accountId) await fetchConfig(accountId);
    } catch (err) {
      console.error('Save error:', err);
      toast.error(t('saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection() {
    try {
      setTesting(true);
      const res = await fetch('/api/whatsapp/config', { method: 'GET' });
      const payload = await res.json();

      if (payload.connected) {
        setConnectionStatus('connected');
        setResetReason(null);
        setStatusMessage('');
        setStatusMeta(null);
        setWabaSubscription(payload.waba_subscription ?? null);
        toast.success(
          payload.phone_info?.verified_name
            ? t('connectedTo', { name: payload.phone_info.verified_name })
            : t('apiConnectionOk')
        );
      } else {
        setConnectionStatus('disconnected');
        setResetReason(
          payload.needs_reset
            ? 'token_corrupted'
            : payload.reason === 'meta_api_error'
              ? 'meta_api_error'
              : null
        );
        setStatusMessage(payload.message || '');
        setStatusMeta(payload.meta ?? null);
        setWabaSubscription(null);
        toast.error(payload.message || t('apiConnectionFailed'), {
          duration: 10000,
        });
      }
    } catch (err) {
      console.error('Test connection error:', err);
      setConnectionStatus('disconnected');
      toast.error(t('connectionTestFailed'));
    } finally {
      setTesting(false);
    }
  }

  async function handleVerifyRegistration() {
    setVerifyingRegistration(true);
    setRegistrationProbe(null);
    try {
      const res = await fetch('/api/whatsapp/config/verify-registration', {
        method: 'GET',
      });
      const data = (await res.json()) as RegistrationProbe;
      setRegistrationProbe(data);
      if (data.live) {
        toast.success(t('fullyWired'));
      } else {
        toast.error(t('notFullyRegistered'), { duration: 8000 });
      }
      if (accountId) await fetchConfig(accountId);
    } catch (err) {
      console.error('verify-registration failed:', err);
      toast.error(t('verifyEndpointUnreachable'));
    } finally {
      setVerifyingRegistration(false);
    }
  }

  async function handleReset() {
    if (!confirm(t('resetConfirm'))) {
      return;
    }

    try {
      setResetting(true);
      const res = await fetch('/api/whatsapp/config', { method: 'DELETE' });
      const data = await res.json();

      if (!res.ok) {
        toast.error(data.error || t('resetFailed'));
        return;
      }

      toast.success(t('resetDone'));
      setConfig(null);
      setPhoneNumberId('');
      setWabaId('');
      setAccessToken('');
      setVerifyToken('');
      setTokenEdited(false);
      setConnectionStatus('disconnected');
      setResetReason(null);
      setStatusMessage('');
      setStatusMeta(null);
      setSaveFailure(null);
      setWabaSubscription(null);
    } catch (err) {
      console.error('Reset error:', err);
      toast.error(t('resetFailed'));
    } finally {
      setResetting(false);
    }
  }

  function handleCopyWebhookUrl() {
    navigator.clipboard.writeText(webhookUrl);
    toast.success(t('webhookCopied'));
  }

  if (loading) {
    return (
      <section className="animate-in fade-in-50 duration-200">
        <SettingsPanelHead title={t('title')} description={t('description')} />
        <div className="flex items-center justify-center py-12">
          <Loader2 className="text-primary size-6 animate-spin" />
        </div>
      </section>
    );
  }

  const showResetBanner = resetReason === 'token_corrupted';

  // Step + code + trace id in small muted text, so a user can quote
  // them to Meta support (issue #505). The step names are wire values
  // from the route, shown verbatim.
  const renderMetaDetails = (meta: MetaErrorMeta) => (
    <div className="text-muted-foreground mt-2 space-y-0.5 text-[11px] leading-relaxed break-all">
      <p>
        {t('metaErrorStep')}: <code>{meta.step}</code>
        {meta.code !== null && meta.code !== undefined && (
          <>
            {' · '}
            {t('metaErrorCode')}:{' '}
            <code>
              {meta.code}
              {meta.subcode !== null && meta.subcode !== undefined
                ? `/${meta.subcode}`
                : ''}
            </code>
          </>
        )}
        {meta.fbtrace_id && (
          <>
            {' · '}
            {t('metaErrorTrace')}: <code>{meta.fbtrace_id}</code>
          </>
        )}
      </p>
      {meta.message && (
        <p>
          {t('metaErrorMessage')}: {meta.message}
        </p>
      )}
      <p>{t('metaErrorDetailsHint')}</p>
    </div>
  );

  return (
    <section className="animate-in fade-in-50 duration-200">
      <SettingsPanelHead title={t('title')} description={t('description')} />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        {/* Main config form */}
        <div className="space-y-6">
          {/* Corrupted-token reset banner */}
          {showResetBanner && (
            <Alert className="border-amber-600/40 bg-amber-950/40">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-400" />
                <div className="flex-1">
                  <AlertTitle className="mb-1 text-amber-200">
                    {t('tokenCorrupted')}
                  </AlertTitle>
                  <AlertDescription className="text-sm text-amber-100/80">
                    {statusMessage}
                  </AlertDescription>
                  <Button
                    onClick={handleReset}
                    disabled={resetting}
                    size="sm"
                    className="mt-3 bg-amber-600 text-white hover:bg-amber-700"
                  >
                    {resetting ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        {t('resetting')}
                      </>
                    ) : (
                      <>
                        <RotateCcw className="size-4" />
                        {t('resetConfig')}
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </Alert>
          )}

          {/* Last save failed — why, which field, and what to quote to Meta */}
          {saveFailure && (
            <Alert className="border-red-700/50 bg-red-950/30">
              <div className="flex items-start gap-3">
                <XCircle className="mt-0.5 size-5 shrink-0 text-red-400" />
                <div className="min-w-0 flex-1">
                  <AlertTitle className="mb-1 text-red-200">
                    {t('lastSaveFailed')}
                  </AlertTitle>
                  <AlertDescription className="text-sm text-red-100/80">
                    {saveFailure.message}
                  </AlertDescription>
                  {saveFailure.meta && renderMetaDetails(saveFailure.meta)}
                </div>
              </div>
            </Alert>
          )}

          {/* Connection Status */}
          <Alert className="bg-card border-border">
            <div className="flex items-center gap-2">
              {connectionStatus === 'connected' ? (
                <CheckCircle2 className="text-primary size-4" />
              ) : (
                <XCircle className="size-4 text-red-500" />
              )}
              <AlertTitle className="text-foreground mb-0">
                {connectionStatus === 'connected'
                  ? t('credentialsValid')
                  : t('notConnected')}
              </AlertTitle>
            </div>
            <AlertDescription className="text-muted-foreground">
              {connectionStatus === 'connected'
                ? t('connectedDesc')
                : statusMessage || t('notConnectedDesc')}
            </AlertDescription>
            {connectionStatus === 'connected' && wabaSubscription?.checked && (
              <p
                className={
                  'mt-1 text-xs ' +
                  (wabaSubscription.subscribed === false
                    ? 'text-amber-300'
                    : 'text-muted-foreground')
                }
              >
                {wabaSubscription.subscribed === false
                  ? t('wabaNotSubscribed')
                  : wabaSubscription.subscribed === true
                    ? t('wabaSubscribed')
                    : wabaSubscription.error}
              </p>
            )}
            {connectionStatus !== 'connected' &&
              statusMeta &&
              renderMetaDetails(statusMeta)}
          </Alert>

          {/* Registration Status — the "is it actually live?" check.
            Credentials being valid is necessary but not sufficient;
            without a successful /register call the number won't
            receive inbound events. Surface this dimension separately
            so users don't trust a misleading green banner. */}
          {config && (
            <Alert
              className={
                isRegistered
                  ? 'border-emerald-700/50 bg-emerald-950/30'
                  : 'border-amber-700/50 bg-amber-950/30'
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {isRegistered ? (
                    <CheckCircle2 className="size-4 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="size-4 text-amber-400" />
                  )}
                  <AlertTitle
                    className={
                      'mb-0 ' +
                      (isRegistered ? 'text-emerald-200' : 'text-amber-200')
                    }
                  >
                    {isRegistered ? t('registered') : t('notRegistered')}
                  </AlertTitle>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleVerifyRegistration}
                  disabled={verifyingRegistration}
                  className="border-border text-foreground hover:bg-muted h-7 bg-transparent"
                >
                  {verifyingRegistration ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Zap className="size-3.5" />
                  )}
                  {t('verifyWithMeta')}
                </Button>
              </div>
              <AlertDescription className="text-muted-foreground mt-2 text-xs leading-relaxed">
                {isRegistered ? (
                  <span
                    dangerouslySetInnerHTML={{
                      __html: t('subscribedSince', {
                        date: config.registered_at
                          ? new Date(config.registered_at).toLocaleString()
                          : t('unknownDate'),
                      }),
                    }}
                  />
                ) : lastRegistrationError ? (
                  <>
                    {t('lastAttemptFailed')}
                    <span className="text-red-300">
                      &quot;{lastRegistrationError}&quot;
                    </span>
                    . {t('retryHint')}
                  </>
                ) : (
                  <>{t('noRegistrationHint')}</>
                )}
              </AlertDescription>

              {registrationProbe && (
                <div className="border-border bg-card/60 mt-3 space-y-1.5 rounded border px-3 py-2 text-[11px]">
                  <p className="text-foreground font-medium">
                    {t('diagnosticLastRun')}
                    <span
                      className={
                        registrationProbe.live
                          ? 'text-emerald-400'
                          : 'text-amber-400'
                      }
                    >
                      {registrationProbe.live ? t('live') : t('notLive')}
                    </span>
                  </p>
                  <ul className="text-muted-foreground space-y-0.5">
                    {Object.entries(registrationProbe.checks).map(([k, v]) => (
                      <li key={k} className="flex items-center gap-1.5">
                        {v === true ? (
                          <CheckCircle2 className="size-3 shrink-0 text-emerald-400" />
                        ) : v === false ? (
                          <XCircle className="size-3 shrink-0 text-red-400" />
                        ) : (
                          <span className="border-border size-3 shrink-0 rounded-full border" />
                        )}
                        <code className="text-muted-foreground">{k}</code>
                      </li>
                    ))}
                  </ul>
                  {(registrationProbe.errors ?? []).length > 0 && (
                    <ul className="space-y-0.5 pt-1 text-red-300">
                      {registrationProbe.errors?.map((e, i) => (
                        <li key={i}>• {e}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </Alert>
          )}

          {/* Meta Embedded Signup Banner / Action */}
          {canEditSettings && (
            <Card className="from-card border-emerald-600/30 bg-gradient-to-br to-emerald-950/10 shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <Zap className="size-5" />
                  </div>
                  <div>
                    <CardTitle className="text-foreground text-base sm:text-lg">
                      {t('connectWhatsApp')}
                    </CardTitle>
                    <CardDescription className="text-muted-foreground text-xs sm:text-sm">
                      {t('connectWhatsAppDesc')}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {connectError && (
                  <Alert className="border-red-700/50 bg-red-950/30">
                    <div className="flex items-start gap-2.5">
                      <XCircle className="mt-0.5 size-4 shrink-0 text-red-400" />
                      <div className="flex-1 text-xs text-red-200">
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
                      {t('connectWhatsApp')}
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
              </CardContent>
            </Card>
          )}

          {/* Payment Method & Templates Checklist Items */}
          {connectionStatus === 'connected' && (
            <div className="space-y-3">
              <Card className="border-amber-600/30 bg-amber-950/10">
                <CardContent className="flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-500" />
                    <div>
                      <p className="text-foreground text-sm font-semibold">
                        {t('paymentMethodNoticeTitle')}
                      </p>
                      <p className="text-muted-foreground mt-0.5 text-xs">
                        {t('paymentMethodNoticeDesc')}
                      </p>
                    </div>
                  </div>
                  <a
                    href="https://business.facebook.com/wa/manage/home"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      buttonVariants({ variant: 'outline', size: 'sm' }),
                      'flex min-h-[44px] shrink-0 items-center gap-1.5 border-amber-600/40 text-amber-500 hover:bg-amber-500/10 sm:min-h-0'
                    )}
                  >
                    <span>{t('goToWhatsAppManager')}</span>
                    <ExternalLink className="size-3.5" />
                  </a>
                </CardContent>
              </Card>

              <Card className="border-border bg-card">
                <CardContent className="flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center">
                  <div className="flex items-start gap-3">
                    <Sparkles className="text-primary mt-0.5 size-5 shrink-0" />
                    <div>
                      <p className="text-foreground text-sm font-semibold">
                        {t('templatesChecklistTitle')}
                      </p>
                      <p className="text-muted-foreground mt-0.5 text-xs">
                        {t('templatesChecklistDesc')}
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/settings?tab=templates"
                    className={cn(
                      buttonVariants({ variant: 'outline', size: 'sm' }),
                      'flex min-h-[44px] shrink-0 items-center gap-1.5 sm:min-h-0'
                    )}
                  >
                    <span>{t('manageTemplates')}</span>
                  </Link>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Advanced: Manual Credentials Form */}
          <Accordion className="w-full">
            <AccordionItem className="border-border bg-card rounded-lg border">
              <AccordionTrigger className="text-foreground px-4 py-3 text-sm font-medium hover:no-underline">
                <span className="flex items-center gap-2">
                  <Sparkles className="text-muted-foreground size-4" />
                  <span>{t('manualSetupTitle')}</span>
                </span>
              </AccordionTrigger>
              <AccordionContent className="space-y-6 px-4 pt-1 pb-4">
                <p className="text-muted-foreground text-xs">
                  {t('manualSetupDesc')}
                </p>

                {/* API Credentials */}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-foreground">
                      {t('apiCredentialsTitle')}
                    </CardTitle>
                    <CardDescription className="text-muted-foreground">
                      {t('apiCredentialsDesc')}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label className="text-muted-foreground">
                        {t('phoneNumberId')}
                      </Label>
                      <Input
                        placeholder={t('phoneNumberIdPlaceholder')}
                        value={phoneNumberId}
                        onChange={(e) => setPhoneNumberId(e.target.value)}
                        className="bg-muted border-border text-foreground placeholder:text-muted-foreground"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-muted-foreground">
                        {t('wabaId')}
                      </Label>
                      <Input
                        placeholder={t('wabaIdPlaceholder')}
                        value={wabaId}
                        onChange={(e) => setWabaId(e.target.value)}
                        className="bg-muted border-border text-foreground placeholder:text-muted-foreground"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-muted-foreground">
                        {t('accessToken')}
                      </Label>
                      <div className="relative">
                        <Input
                          type={showToken ? 'text' : 'password'}
                          placeholder={t('accessTokenPlaceholder')}
                          value={accessToken}
                          onChange={(e) => {
                            setAccessToken(e.target.value);
                            setTokenEdited(true);
                          }}
                          onFocus={() => {
                            if (accessToken === MASKED_TOKEN) {
                              setAccessToken('');
                              setTokenEdited(true);
                            }
                          }}
                          className="bg-muted border-border text-foreground placeholder:text-muted-foreground pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowToken(!showToken)}
                          className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2 transition-colors"
                        >
                          {showToken ? (
                            <EyeOff className="size-4" />
                          ) : (
                            <Eye className="size-4" />
                          )}
                        </button>
                      </div>
                      {config && !tokenEdited && (
                        <p className="text-muted-foreground text-xs">
                          {t('tokenHidden')}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label className="text-muted-foreground">
                        {t('webhookVerifyToken')}
                      </Label>
                      <Input
                        placeholder={t('webhookVerifyTokenPlaceholder')}
                        value={verifyToken}
                        onChange={(e) => setVerifyToken(e.target.value)}
                        className="bg-muted border-border text-foreground placeholder:text-muted-foreground"
                      />
                      <p className="text-muted-foreground text-xs">
                        {t('webhookVerifyTokenHint')}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-muted-foreground">
                        {t('twoStepPin')}
                        <span className="text-muted-foreground ml-1">
                          {t('optional')}
                        </span>
                      </Label>
                      <Input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder={t('pinPlaceholder')}
                        value={pin}
                        onChange={(e) =>
                          setPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                        }
                        className="bg-muted border-border text-foreground placeholder:text-muted-foreground tracking-widest"
                      />
                      <p className="text-muted-foreground text-xs leading-relaxed">
                        <span
                          dangerouslySetInnerHTML={{ __html: t('pinHint') }}
                        />
                      </p>
                    </div>
                  </CardContent>
                </Card>

                {/* Webhook URL */}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-foreground">
                      {t('webhookTitle')}
                    </CardTitle>
                    <CardDescription className="text-muted-foreground">
                      {t('webhookDesc')}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2">
                      <Label className="text-muted-foreground">
                        {t('webhookUrl')}
                      </Label>
                      <div className="flex gap-2">
                        <Input
                          readOnly
                          value={webhookUrl}
                          className="bg-muted border-border text-muted-foreground font-mono text-sm"
                        />
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={handleCopyWebhookUrl}
                          className="border-border text-muted-foreground hover:text-foreground hover:bg-muted shrink-0"
                        >
                          <Copy className="size-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Action Buttons */}
                <div className="flex flex-wrap gap-3">
                  <Button
                    onClick={handleSave}
                    disabled={saving}
                    className="bg-primary hover:bg-primary/90 text-primary-foreground min-h-[44px]"
                  >
                    {saving ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        {t('saving')}
                      </>
                    ) : (
                      t('saveConfig')
                    )}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={handleTestConnection}
                    disabled={testing || !config}
                    className="border-border text-muted-foreground hover:text-foreground hover:bg-muted min-h-[44px]"
                  >
                    {testing ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        {t('testing')}
                      </>
                    ) : (
                      <>
                        <Zap className="size-4" />
                        {t('testConnection')}
                      </>
                    )}
                  </Button>
                  {config && (
                    <Button
                      variant="outline"
                      onClick={handleReset}
                      disabled={resetting}
                      className="min-h-[44px] border-red-900 text-red-400 hover:bg-red-950/40 hover:text-red-300"
                    >
                      {resetting ? (
                        <>
                          <Loader2 className="size-4 animate-spin" />
                          {t('resetting')}
                        </>
                      ) : (
                        <>
                          <RotateCcw className="size-4" />
                          {t('resetConfig')}
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>

          {/* Attachment retention. Only meaningful once a number is
            connected, since it governs what the webhook does with
            inbound media. */}
          {config && (
            <Card>
              <CardHeader>
                <CardTitle className="text-foreground">
                  {t('mediaTitle')}
                </CardTitle>
                <CardDescription className="text-muted-foreground">
                  {t('mediaDesc')}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="border-border flex items-center justify-between gap-4 rounded-md border p-3">
                  <div>
                    <p className="text-foreground text-sm font-medium">
                      {t('mirrorInbound')}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {t('mirrorInboundDesc')}
                    </p>
                    {!mirrorMedia && (
                      <p className="mt-1 text-xs text-amber-600 dark:text-amber-500">
                        {t('mirrorInboundOffWarning')}
                      </p>
                    )}
                  </div>
                  <Switch
                    checked={mirrorMedia}
                    onCheckedChange={handleToggleMirrorMedia}
                    disabled={savingMirror || !canEditSettings}
                    aria-label={t('mirrorInbound')}
                  />
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Setup Instructions Sidebar */}
        <div className="space-y-4">
          <Card className="border-primary/40 bg-primary/5">
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2">
                <Sparkles className="text-primary size-4" />
                <CardTitle className="text-foreground text-sm font-semibold">
                  Interactive Onboarding Playbook
                </CardTitle>
              </div>
              <CardDescription className="text-muted-foreground text-xs">
                Need an interactive visual walkthrough, credential validator, or
                simulated WhatsApp chatbot?
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              <Link href="/onboarding-playbook" target="_blank">
                <Button
                  size="sm"
                  variant="outline"
                  className="border-primary/30 hover:bg-primary/10 w-full gap-1.5 text-xs"
                >
                  <ExternalLink className="size-3.5" /> Launch Playbook (New
                  Tab)
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-foreground text-base">
                {t('setupInstructions')}
              </CardTitle>
              <CardDescription className="text-muted-foreground">
                {t('setupInstructionsDesc')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Accordion>
                <AccordionItem className="border-border">
                  <AccordionTrigger className="text-muted-foreground hover:text-foreground hover:no-underline">
                    <span className="flex items-center gap-2">
                      <span className="bg-primary text-primary-foreground flex size-5 items-center justify-center rounded-full text-xs font-bold">
                        1
                      </span>
                      {t('step1')}
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="text-muted-foreground">
                    <ol className="list-inside list-decimal space-y-1 text-sm">
                      <li dangerouslySetInnerHTML={{ __html: t('step1_1') }} />
                      <li>{t('step1_2')}</li>
                      <li>{t('step1_3')}</li>
                      <li>{t('step1_4')}</li>
                    </ol>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem className="border-border">
                  <AccordionTrigger className="text-muted-foreground hover:text-foreground hover:no-underline">
                    <span className="flex items-center gap-2">
                      <span className="bg-primary text-primary-foreground flex size-5 items-center justify-center rounded-full text-xs font-bold">
                        2
                      </span>
                      {t('step2')}
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="text-muted-foreground">
                    <ol className="list-inside list-decimal space-y-1 text-sm">
                      <li>{t('step2_1')}</li>
                      <li>{t('step2_2')}</li>
                      <li>{t('step2_3')}</li>
                    </ol>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem className="border-border">
                  <AccordionTrigger className="text-muted-foreground hover:text-foreground hover:no-underline">
                    <span className="flex items-center gap-2">
                      <span className="bg-primary text-primary-foreground flex size-5 items-center justify-center rounded-full text-xs font-bold">
                        3
                      </span>
                      {t('step3')}
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="text-muted-foreground">
                    <ol className="list-inside list-decimal space-y-1 text-sm">
                      <li>{t('step3_1')}</li>
                      <li
                        dangerouslySetInnerHTML={{ __html: t.raw('step3_2') }}
                      />
                      <li
                        dangerouslySetInnerHTML={{ __html: t.raw('step3_3') }}
                      />
                      <li
                        dangerouslySetInnerHTML={{ __html: t.raw('step3_4') }}
                      />
                    </ol>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem className="border-border">
                  <AccordionTrigger className="text-muted-foreground hover:text-foreground hover:no-underline">
                    <span className="flex items-center gap-2">
                      <span className="bg-primary text-primary-foreground flex size-5 items-center justify-center rounded-full text-xs font-bold">
                        4
                      </span>
                      {t('step4')}
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="text-muted-foreground">
                    <ol className="list-inside list-decimal space-y-1 text-sm">
                      <li>{t('step4_1')}</li>
                      <li>{t('step4_2')}</li>
                      <li
                        dangerouslySetInnerHTML={{ __html: t.raw('step4_3') }}
                      />
                      <li
                        dangerouslySetInnerHTML={{ __html: t.raw('step4_4') }}
                      />
                      <li>{t('step4_5')}</li>
                    </ol>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>

              <div className="border-border mt-4 border-t pt-4">
                <a
                  href="https://developers.facebook.com/docs/whatsapp/cloud-api/get-started"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:text-primary/80 inline-flex items-center gap-1.5 text-sm transition-colors"
                >
                  <ExternalLink className="size-3.5" />
                  {t('metaDocs')}
                </a>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
