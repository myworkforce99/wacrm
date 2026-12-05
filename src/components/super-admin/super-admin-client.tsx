'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import {
  Activity,
  ArrowLeft,
  Bot,
  Building2,
  CheckCircle2,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

type Tab = 'tenants' | 'whatsapp' | 'ai' | 'health';

interface TenantItem {
  id: string;
  name: string;
  owner_name: string | null;
  owner_email: string | null;
  subscription_status:
    'trialing' | 'active' | 'past_due' | 'canceled' | 'paused';
  plan_tier: 'starter' | 'growth' | 'pro';
  seat_limit: number;
  current_period_end: string | null;
  ai_monthly_token_limit: number | null;
  member_count: number;
  ai_tokens_this_month: number;
  created_at: string;
  whatsapp: {
    configured: boolean;
    phone_number_id?: string | null;
    waba_id?: string | null;
    status?: string | null;
    onboarding_method?: string | null;
    registered_at?: string | null;
    last_registration_error?: string | null;
    mirror_inbound_media?: boolean;
  };
}

interface WhatsAppProbeResult {
  live: boolean;
  checks: Record<string, boolean | null>;
  errors?: string[];
  phone_info?: {
    verified_name?: string;
    display_phone_number?: string;
  } | null;
}

interface WhatsAppDetailsResponse {
  configured: boolean;
  config: {
    phone_number_id: string;
    waba_id: string | null;
    business_id: string | null;
    onboarding_method: string;
    status: string;
    registered_at: string | null;
    subscribed_apps_at: string | null;
    last_registration_error: string | null;
    mirror_inbound_media: boolean;
    has_access_token: boolean;
    has_verify_token: boolean;
    has_pin: boolean;
    updated_at: string;
  } | null;
  probe?: WhatsAppProbeResult;
}

interface AiUsageResponse {
  window_days: number;
  totals: {
    calls: number;
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  by_tenant: Array<{
    account_id: string;
    account_name: string;
    plan_tier: string;
    ai_monthly_token_limit: number | null;
    calls: number;
    total_tokens: number;
  }>;
  by_model: Array<{
    provider: string;
    model: string;
    calls: number;
    total_tokens: number;
  }>;
  by_mode: Array<{
    mode: string;
    calls: number;
    total_tokens: number;
  }>;
  platform_settings: {
    ai_provider: 'openai' | 'anthropic' | 'gemini' | null;
    ai_model: string | null;
  };
  effective_ai: { provider: string; model: string } | null;
  env_status: {
    hasGeminiKey: boolean;
    hasOpenAiKey: boolean;
    hasAnthropicKey: boolean;
    hasEmbeddingsKey: boolean;
    envProvider: string | null;
    envModel: string | null;
  };
}

interface HealthResponse {
  env: {
    inbound_email_domain: string | null;
    inbound_email_configured: boolean;
    cron_secret_configured: boolean;
    internal_api_secret_configured: boolean;
    meta_app_configured: boolean;
    meta_embedded_signup_configured: boolean;
    stripe_configured: boolean;
    encryption_key_configured: boolean;
    ai: {
      hasGeminiKey: boolean;
      hasOpenAiKey: boolean;
      hasAnthropicKey: boolean;
      hasEmbeddingsKey: boolean;
    };
  };
  whatsapp_summary: {
    total_configured: number;
    healthy_count: number;
    unhealthy: Array<{
      account_id: string;
      account_name: string;
      phone_number_id: string;
      status: string;
      registered_at: string | null;
      last_registration_error: string | null;
    }>;
  };
  failed_social_posts: Array<{
    id: string;
    account_name: string;
    platform: string;
    failure_reason: string | null;
    retry_count: number;
    last_attempt_at: string | null;
  }>;
  failed_automation_logs: Array<{
    id: string;
    account_name: string;
    error_message: string | null;
    created_at: string;
  }>;
}

const DEFAULT_PROVIDER_SENTINEL = '__env__';

export function SuperAdminClient({
  operatorEmail,
}: {
  operatorEmail: string | null;
}) {
  const t = useTranslations('SuperAdmin');
  const [tab, setTab] = useState<Tab>('tenants');

  // Tenants state
  const [tenants, setTenants] = useState<TenantItem[]>([]);
  const [tenantsLoading, setTenantsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [tierFilter, setTierFilter] = useState('all');

  // Edit tenant modal
  const [editingTenant, setEditingTenant] = useState<TenantItem | null>(null);
  const [editStatus, setEditStatus] =
    useState<TenantItem['subscription_status']>('trialing');
  const [editTier, setEditTier] = useState<TenantItem['plan_tier']>('starter');
  const [editSeats, setEditSeats] = useState('5');
  const [editPeriodEnd, setEditPeriodEnd] = useState('');
  const [editAiLimit, setEditAiLimit] = useState('');
  const [savingTenant, setSavingTenant] = useState(false);

  // WhatsApp Ops state
  const [selectedWaAccountId, setSelectedWaAccountId] = useState('');
  const [waDetails, setWaDetails] = useState<WhatsAppDetailsResponse | null>(
    null
  );
  const [waLoading, setWaLoading] = useState(false);
  const [waProbing, setWaProbing] = useState(false);
  const [waSaving, setWaSaving] = useState(false);
  const [waPhoneId, setWaPhoneId] = useState('');
  const [waWabaId, setWaWabaId] = useState('');
  const [waAccessToken, setWaAccessToken] = useState('');
  const [waVerifyToken, setWaVerifyToken] = useState('');
  const [waPin, setWaPin] = useState('');
  const [waMirrorMedia, setWaMirrorMedia] = useState(true);

  // AI Ops state
  const [aiUsage, setAiUsage] = useState<AiUsageResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiProviderOverride, setAiProviderOverride] = useState(
    DEFAULT_PROVIDER_SENTINEL
  );
  const [aiModelOverride, setAiModelOverride] = useState('');
  const [savingAiSettings, setSavingAiSettings] = useState(false);

  // Health state
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);

  const loadTenants = useCallback(async () => {
    setTenantsLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (tierFilter !== 'all') params.set('tier', tierFilter);

      const res = await fetch(`/api/super-admin/tenants?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('loadFailed'));
        return;
      }
      const list = (data.tenants ?? []) as TenantItem[];
      setTenants(list);
      setSelectedWaAccountId((prev) => prev || list[0]?.id || '');
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setTenantsLoading(false);
    }
  }, [search, statusFilter, tierFilter, t]);

  const loadWhatsApp = useCallback(
    async (acctId: string, withProbe = false) => {
      if (!acctId) return;
      if (withProbe) setWaProbing(true);
      else setWaLoading(true);
      try {
        const res = await fetch(
          `/api/super-admin/whatsapp/${acctId}${withProbe ? '?probe=1' : ''}`,
          { cache: 'no-store' }
        );
        const data = (await res.json()) as WhatsAppDetailsResponse & {
          error?: string;
        };
        if (!res.ok) {
          toast.error(data.error || t('loadFailed'));
          return;
        }
        setWaDetails(data);
        if (data.config) {
          setWaPhoneId(data.config.phone_number_id || '');
          setWaWabaId(data.config.waba_id || '');
          setWaMirrorMedia(data.config.mirror_inbound_media);
        } else {
          setWaPhoneId('');
          setWaWabaId('');
          setWaMirrorMedia(true);
        }
        setWaAccessToken('');
        setWaVerifyToken('');
        setWaPin('');
      } catch {
        toast.error(t('loadFailed'));
      } finally {
        setWaLoading(false);
        setWaProbing(false);
      }
    },
    [t]
  );

  const loadAiUsage = useCallback(async () => {
    setAiLoading(true);
    try {
      const res = await fetch('/api/super-admin/ai-usage?days=30', {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('loadFailed'));
        return;
      }
      setAiUsage(data as AiUsageResponse);
      setAiProviderOverride(
        data.platform_settings?.ai_provider || DEFAULT_PROVIDER_SENTINEL
      );
      setAiModelOverride(data.platform_settings?.ai_model || '');
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setAiLoading(false);
    }
  }, [t]);

  const loadHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const res = await fetch('/api/super-admin/health', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('loadFailed'));
        return;
      }
      setHealth(data as HealthResponse);
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setHealthLoading(false);
    }
  }, [t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadTenants();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadTenants]);

  useEffect(() => {
    if (tab === 'whatsapp' && selectedWaAccountId) {
      void loadWhatsApp(selectedWaAccountId, false);
    } else if (tab === 'ai') {
      void loadAiUsage();
    } else if (tab === 'health') {
      void loadHealth();
    }
  }, [tab, selectedWaAccountId, loadWhatsApp, loadAiUsage, loadHealth]);

  const openEditTenant = (tenant: TenantItem) => {
    setEditingTenant(tenant);
    setEditStatus(tenant.subscription_status);
    setEditTier(tenant.plan_tier);
    setEditSeats(String(tenant.seat_limit));
    setEditPeriodEnd(
      tenant.current_period_end ? tenant.current_period_end.slice(0, 10) : ''
    );
    setEditAiLimit(
      tenant.ai_monthly_token_limit != null
        ? String(tenant.ai_monthly_token_limit)
        : ''
    );
  };

  const handleSaveTenant = async () => {
    if (!editingTenant) return;
    setSavingTenant(true);
    try {
      const seats = Math.max(1, Math.floor(Number(editSeats) || 1));
      const periodIso = editPeriodEnd.trim()
        ? new Date(`${editPeriodEnd.trim()}T23:59:59.000Z`).toISOString()
        : null;
      const aiLimit = editAiLimit.trim()
        ? Math.max(0, Math.floor(Number(editAiLimit)))
        : null;

      const res = await fetch(`/api/super-admin/tenants/${editingTenant.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription_status: editStatus,
          plan_tier: editTier,
          seat_limit: seats,
          current_period_end: periodIso,
          ai_monthly_token_limit: aiLimit,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return;
      }
      toast.success(t('tenantUpdated'));
      setEditingTenant(null);
      await loadTenants();
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setSavingTenant(false);
    }
  };

  const handleSaveWhatsApp = async () => {
    if (!selectedWaAccountId) return;
    setWaSaving(true);
    try {
      const res = await fetch(
        `/api/super-admin/whatsapp/${selectedWaAccountId}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone_number_id: waPhoneId.trim(),
            waba_id: waWabaId.trim() || null,
            access_token: waAccessToken.trim() || undefined,
            verify_token: waVerifyToken.trim() || null,
            pin: waPin.trim() || null,
            mirror_inbound_media: waMirrorMedia,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return;
      }
      if (data.registration_error) {
        toast.error(data.registration_error);
      } else {
        toast.success(t('waSaved'));
      }
      await loadWhatsApp(selectedWaAccountId, true);
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setWaSaving(false);
    }
  };

  const handleToggleWaMirror = async (next: boolean) => {
    if (!selectedWaAccountId || !waDetails?.configured) return;
    setWaMirrorMedia(next);
    try {
      const res = await fetch(
        `/api/super-admin/whatsapp/${selectedWaAccountId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mirror_inbound_media: next }),
        }
      );
      if (!res.ok) {
        setWaMirrorMedia(!next);
        toast.error(t('saveFailed'));
        return;
      }
      toast.success(t('waSaved'));
    } catch {
      setWaMirrorMedia(!next);
      toast.error(t('saveFailed'));
    }
  };

  const handleDeleteWhatsApp = async () => {
    if (!selectedWaAccountId) return;
    setWaSaving(true);
    try {
      const res = await fetch(
        `/api/super-admin/whatsapp/${selectedWaAccountId}`,
        { method: 'DELETE' }
      );
      if (!res.ok) {
        toast.error(t('saveFailed'));
        return;
      }
      toast.success(t('waReset'));
      await loadWhatsApp(selectedWaAccountId, false);
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setWaSaving(false);
    }
  };

  const handleSaveAiSettings = async () => {
    setSavingAiSettings(true);
    try {
      const res = await fetch('/api/super-admin/ai-settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ai_provider:
            aiProviderOverride === DEFAULT_PROVIDER_SENTINEL
              ? null
              : aiProviderOverride,
          ai_model: aiModelOverride.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return;
      }
      toast.success(t('aiSettingsSaved'));
      await loadAiUsage();
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setSavingAiSettings(false);
    }
  };

  return (
    <div className="bg-background min-h-screen">
      <header className="border-border bg-card border-b">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="bg-primary/10 text-primary flex size-10 items-center justify-center rounded-xl">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <h1 className="text-foreground text-lg font-bold tracking-tight">
                {t('title')}
              </h1>
              <p className="text-muted-foreground text-xs">
                {t('subtitle', { email: operatorEmail ?? 'operator' })}
              </p>
            </div>
          </div>

          <Link
            href="/dashboard"
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
          >
            <ArrowLeft className="mr-1.5 size-4" />
            {t('backToCrm')}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-7xl p-4 sm:p-6">
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList className="mb-6 flex h-auto flex-wrap gap-1">
            <TabsTrigger value="tenants">
              <Building2 className="mr-1.5 size-4" />
              {t('tabTenants')}
            </TabsTrigger>
            <TabsTrigger value="whatsapp">
              <MessageSquare className="mr-1.5 size-4" />
              {t('tabWhatsApp')}
            </TabsTrigger>
            <TabsTrigger value="ai">
              <Bot className="mr-1.5 size-4" />
              {t('tabAi')}
            </TabsTrigger>
            <TabsTrigger value="health">
              <Activity className="mr-1.5 size-4" />
              {t('tabHealth')}
            </TabsTrigger>
          </TabsList>

          {/* ── Tab 1: Tenants & Billing Ops ────────────────────────── */}
          <TabsContent value="tenants" className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('searchTenants')}
                  className="pl-9"
                />
              </div>
              <Select
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v || 'all')}
              >
                <SelectTrigger className="w-[160px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('allStatuses')}</SelectItem>
                  <SelectItem value="trialing">trialing</SelectItem>
                  <SelectItem value="active">active</SelectItem>
                  <SelectItem value="past_due">past_due</SelectItem>
                  <SelectItem value="paused">paused</SelectItem>
                  <SelectItem value="canceled">canceled</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={tierFilter}
                onValueChange={(v) => setTierFilter(v || 'all')}
              >
                <SelectTrigger className="w-[150px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('allTiers')}</SelectItem>
                  <SelectItem value="starter">starter</SelectItem>
                  <SelectItem value="growth">growth</SelectItem>
                  <SelectItem value="pro">pro</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" onClick={() => loadTenants()}>
                <RefreshCw className="mr-1.5 size-3.5" />
                {t('refresh')}
              </Button>
            </div>

            {tenantsLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="text-primary size-6 animate-spin" />
              </div>
            ) : tenants.length === 0 ? (
              <Card>
                <CardContent className="text-muted-foreground py-12 text-center text-sm">
                  {t('noTenants')}
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-3">
                {tenants.map((tenant) => (
                  <Card key={tenant.id}>
                    <CardContent className="flex flex-col justify-between gap-4 p-4 md:flex-row md:items-center">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-foreground font-semibold">
                            {tenant.name}
                          </span>
                          <Badge variant="outline" className="capitalize">
                            {tenant.plan_tier}
                          </Badge>
                          <Badge
                            variant={
                              tenant.subscription_status === 'active' ||
                              tenant.subscription_status === 'trialing'
                                ? 'default'
                                : 'destructive'
                            }
                          >
                            {tenant.subscription_status}
                          </Badge>
                          {tenant.whatsapp.configured && (
                            <Badge variant="secondary">
                              WA:{' '}
                              {tenant.whatsapp.registered_at
                                ? 'registered'
                                : 'unregistered'}
                            </Badge>
                          )}
                        </div>
                        <p className="text-muted-foreground text-xs">
                          {tenant.owner_name || tenant.owner_email || '—'} ·{' '}
                          <code className="text-[11px]">{tenant.id}</code>
                        </p>
                        <p className="text-muted-foreground text-xs">
                          {t('tenantStats', {
                            members: tenant.member_count,
                            seats: tenant.seat_limit,
                            tokens:
                              tenant.ai_tokens_this_month.toLocaleString(),
                            cap:
                              tenant.ai_monthly_token_limit != null
                                ? tenant.ai_monthly_token_limit.toLocaleString()
                                : t('unlimited'),
                          })}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSelectedWaAccountId(tenant.id);
                            setTab('whatsapp');
                          }}
                        >
                          <MessageSquare className="mr-1.5 size-3.5" />
                          {t('waOpsBtn')}
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => openEditTenant(tenant)}
                        >
                          <SlidersHorizontal className="mr-1.5 size-3.5" />
                          {t('editOpsBtn')}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* ── Tab 2: WhatsApp Ops & Manual Provisioning ───────────── */}
          <TabsContent value="whatsapp" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  {t('waSelectTitle')}
                </CardTitle>
                <CardDescription>{t('waSelectDesc')}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-3">
                <Select
                  value={selectedWaAccountId}
                  onValueChange={(v) => {
                    if (v) setSelectedWaAccountId(v);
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
                  onClick={() => loadWhatsApp(selectedWaAccountId, true)}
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
                    <CardTitle className="text-base">
                      {t('waManualTitle')}
                    </CardTitle>
                    <CardDescription>{t('waManualDesc')}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1.5">
                      <Label>{t('waPhoneIdLabel')}</Label>
                      <Input
                        value={waPhoneId}
                        onChange={(e) => setWaPhoneId(e.target.value)}
                        placeholder="100234567890123"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t('waWabaIdLabel')}</Label>
                      <Input
                        value={waWabaId}
                        onChange={(e) => setWaWabaId(e.target.value)}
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
                        onChange={(e) => setWaAccessToken(e.target.value)}
                        placeholder="EAAG..."
                      />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label>{t('waVerifyTokenLabel')}</Label>
                        <Input
                          value={waVerifyToken}
                          onChange={(e) => setWaVerifyToken(e.target.value)}
                          placeholder={t('waVerifyTokenPlaceholder')}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>{t('waPinLabel')}</Label>
                        <Input
                          value={waPin}
                          maxLength={6}
                          onChange={(e) =>
                            setWaPin(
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
                        onCheckedChange={(v) => {
                          if (waDetails?.configured) {
                            void handleToggleWaMirror(v);
                          } else {
                            setWaMirrorMedia(v);
                          }
                        }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      {waDetails?.configured ? (
                        <Button
                          variant="outline"
                          onClick={handleDeleteWhatsApp}
                          disabled={waSaving}
                          className="text-destructive"
                        >
                          <Trash2 className="mr-1.5 size-4" />
                          {t('resetWaBtn')}
                        </Button>
                      ) : (
                        <span />
                      )}
                      <Button onClick={handleSaveWhatsApp} disabled={waSaving}>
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
                                  <li
                                    key={k}
                                    className="flex items-center gap-1.5"
                                  >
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
          </TabsContent>

          {/* ── Tab 3: Platform AI & Token Usage ────────────────────── */}
          <TabsContent value="ai" className="space-y-6">
            {aiLoading || !aiUsage ? (
              <div className="flex justify-center py-12">
                <Loader2 className="text-primary size-6 animate-spin" />
              </div>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>{t('aiTotalTokens30d')}</CardDescription>
                      <CardTitle className="text-2xl">
                        {aiUsage.totals.total_tokens.toLocaleString()}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>{t('aiTotalCalls30d')}</CardDescription>
                      <CardTitle className="text-2xl">
                        {aiUsage.totals.calls.toLocaleString()}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>{t('aiEffectiveModel')}</CardDescription>
                      <CardTitle className="truncate text-base">
                        {aiUsage.effective_ai
                          ? `${aiUsage.effective_ai.provider} / ${aiUsage.effective_ai.model}`
                          : t('aiNoKeySet')}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      {t('aiPlatformSettingsTitle')}
                    </CardTitle>
                    <CardDescription>
                      {t('aiPlatformSettingsDesc')}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-wrap gap-2 text-xs">
                      <Badge
                        variant={
                          aiUsage.env_status.hasGeminiKey
                            ? 'default'
                            : 'outline'
                        }
                      >
                        GEMINI_API_KEY:{' '}
                        {aiUsage.env_status.hasGeminiKey ? 'OK' : 'missing'}
                      </Badge>
                      <Badge
                        variant={
                          aiUsage.env_status.hasOpenAiKey
                            ? 'default'
                            : 'outline'
                        }
                      >
                        OPENAI_API_KEY:{' '}
                        {aiUsage.env_status.hasOpenAiKey ? 'OK' : 'missing'}
                      </Badge>
                      <Badge
                        variant={
                          aiUsage.env_status.hasAnthropicKey
                            ? 'default'
                            : 'outline'
                        }
                      >
                        ANTHROPIC_API_KEY:{' '}
                        {aiUsage.env_status.hasAnthropicKey ? 'OK' : 'missing'}
                      </Badge>
                      <Badge
                        variant={
                          aiUsage.env_status.hasEmbeddingsKey
                            ? 'default'
                            : 'outline'
                        }
                      >
                        EMBEDDINGS:{' '}
                        {aiUsage.env_status.hasEmbeddingsKey ? 'OK' : 'lexical'}
                      </Badge>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label>{t('aiProviderOverride')}</Label>
                        <Select
                          value={aiProviderOverride}
                          onValueChange={(v) =>
                            setAiProviderOverride(
                              v || DEFAULT_PROVIDER_SENTINEL
                            )
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={DEFAULT_PROVIDER_SENTINEL}>
                              {t('useEnvDefault')}
                            </SelectItem>
                            <SelectItem value="gemini">
                              Google Gemini
                            </SelectItem>
                            <SelectItem value="openai">OpenAI</SelectItem>
                            <SelectItem value="anthropic">
                              Anthropic (Claude)
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label>{t('aiModelOverride')}</Label>
                        <Input
                          value={aiModelOverride}
                          onChange={(e) => setAiModelOverride(e.target.value)}
                          placeholder="e.g. gemini-2.5-flash"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <Button
                        onClick={handleSaveAiSettings}
                        disabled={savingAiSettings}
                      >
                        {savingAiSettings && (
                          <Loader2 className="mr-1.5 size-4 animate-spin" />
                        )}
                        {t('savePlatformAi')}
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      {t('aiUsageByTenant')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {aiUsage.by_tenant.length === 0 ? (
                      <p className="text-muted-foreground text-sm">
                        {t('noAiUsage')}
                      </p>
                    ) : (
                      <div className="divide-border divide-y">
                        {aiUsage.by_tenant.map((row) => (
                          <div
                            key={row.account_id}
                            className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                          >
                            <div>
                              <span className="font-medium">
                                {row.account_name}
                              </span>{' '}
                              <Badge variant="outline" className="capitalize">
                                {row.plan_tier}
                              </Badge>
                            </div>
                            <div className="text-muted-foreground text-xs">
                              {row.calls.toLocaleString()} calls ·{' '}
                              {row.total_tokens.toLocaleString()} tokens
                              {row.ai_monthly_token_limit != null
                                ? ` / ${row.ai_monthly_token_limit.toLocaleString()}`
                                : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </>
            )}
          </TabsContent>

          {/* ── Tab 4: Webhook & Cron Health ────────────────────────── */}
          <TabsContent value="health" className="space-y-6">
            {healthLoading || !health ? (
              <div className="flex justify-center py-12">
                <Loader2 className="text-primary size-6 animate-spin" />
              </div>
            ) : (
              <>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      {t('healthEnvTitle')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {[
                      {
                        label: 'INBOUND_EMAIL_DOMAIN',
                        ok: health.env.inbound_email_configured,
                        detail: health.env.inbound_email_domain || 'unset',
                      },
                      {
                        label: 'Meta App & Secret',
                        ok: health.env.meta_app_configured,
                        detail: health.env.meta_embedded_signup_configured
                          ? 'Embedded Signup ready'
                          : 'ES config missing',
                      },
                      {
                        label: 'Stripe Billing',
                        ok: health.env.stripe_configured,
                        detail: health.env.stripe_configured
                          ? 'Configured'
                          : 'Missing keys',
                      },
                      {
                        label: 'CRON_SECRET',
                        ok: health.env.cron_secret_configured,
                        detail: health.env.cron_secret_configured
                          ? 'Set'
                          : 'Unset',
                      },
                      {
                        label: 'INTERNAL_API_SECRET',
                        ok: health.env.internal_api_secret_configured,
                        detail: health.env.internal_api_secret_configured
                          ? 'Set'
                          : 'Unset',
                      },
                      {
                        label: 'ENCRYPTION_KEY',
                        ok: health.env.encryption_key_configured,
                        detail: health.env.encryption_key_configured
                          ? 'Set'
                          : 'Unset',
                      },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className="border-border flex items-center justify-between rounded-lg border p-3 text-xs"
                      >
                        <div>
                          <p className="font-mono font-semibold">
                            {item.label}
                          </p>
                          <p className="text-muted-foreground">{item.detail}</p>
                        </div>
                        {item.ok ? (
                          <CheckCircle2 className="size-4 text-emerald-500" />
                        ) : (
                          <XCircle className="size-4 text-amber-500" />
                        )}
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <div className="grid gap-6 lg:grid-cols-2">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">
                        {t('healthSocialFailures')}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-xs">
                      {health.failed_social_posts.length === 0 ? (
                        <p className="text-muted-foreground">
                          {t('healthNone')}
                        </p>
                      ) : (
                        health.failed_social_posts.map((p) => (
                          <div
                            key={p.id}
                            className="border-border rounded-md border p-2.5"
                          >
                            <p className="font-medium">
                              {p.account_name} · {p.platform} (retries:{' '}
                              {p.retry_count})
                            </p>
                            <p className="text-destructive mt-0.5">
                              {p.failure_reason || 'Unknown error'}
                            </p>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">
                        {t('healthAutomationFailures')}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-xs">
                      {health.failed_automation_logs.length === 0 ? (
                        <p className="text-muted-foreground">
                          {t('healthNone')}
                        </p>
                      ) : (
                        health.failed_automation_logs.map((l) => (
                          <div
                            key={l.id}
                            className="border-border rounded-md border p-2.5"
                          >
                            <p className="font-medium">{l.account_name}</p>
                            <p className="text-destructive mt-0.5">
                              {l.error_message || 'Execution error'}
                            </p>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                </div>
              </>
            )}
          </TabsContent>
        </Tabs>
      </main>

      {/* Edit Tenant Ops Dialog */}
      <Dialog
        open={Boolean(editingTenant)}
        onOpenChange={(open) => {
          if (!open) setEditingTenant(null);
        }}
      >
        <DialogContent className="border-border bg-popover max-w-md p-6">
          <DialogHeader>
            <DialogTitle>{t('editOpsTitle')}</DialogTitle>
            <DialogDescription>{editingTenant?.name}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t('subscriptionStatusLabel')}</Label>
                <Select
                  value={editStatus}
                  onValueChange={(v) =>
                    setEditStatus(
                      (v as TenantItem['subscription_status']) || 'trialing'
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="trialing">trialing</SelectItem>
                    <SelectItem value="active">active</SelectItem>
                    <SelectItem value="past_due">past_due</SelectItem>
                    <SelectItem value="paused">paused</SelectItem>
                    <SelectItem value="canceled">canceled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>{t('planTierLabel')}</Label>
                <Select
                  value={editTier}
                  onValueChange={(v) =>
                    setEditTier((v as TenantItem['plan_tier']) || 'starter')
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="starter">starter</SelectItem>
                    <SelectItem value="growth">growth</SelectItem>
                    <SelectItem value="pro">pro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t('seatLimitLabel')}</Label>
                <Input
                  type="number"
                  min={1}
                  value={editSeats}
                  onChange={(e) => setEditSeats(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t('periodEndLabel')}</Label>
                <Input
                  type="date"
                  value={editPeriodEnd}
                  onChange={(e) => setEditPeriodEnd(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>{t('aiMonthlyCapLabel')}</Label>
              <Input
                type="number"
                min={0}
                value={editAiLimit}
                onChange={(e) => setEditAiLimit(e.target.value)}
                placeholder={t('unlimited')}
              />
            </div>
          </div>

          <DialogFooter className="mt-4">
            <Button
              variant="outline"
              onClick={() => setEditingTenant(null)}
              disabled={savingTenant}
            >
              {t('cancel')}
            </Button>
            <Button onClick={handleSaveTenant} disabled={savingTenant}>
              {savingTenant && (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              )}
              {t('save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
