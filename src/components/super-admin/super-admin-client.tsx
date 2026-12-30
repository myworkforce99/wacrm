'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import {
  Activity,
  AlertOctagon,
  ArrowLeft,
  BarChart3,
  Bot,
  Building2,
  CreditCard,
  LifeBuoy,
  Loader2,
  LogOut,
  MessageSquare,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useBrandActions } from '@/hooks/use-brand';
import { ModeToggle } from '@/components/layout/mode-toggle';
import { Button, buttonVariants } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { dateToIsoDateString, parseDateValue } from '@/lib/date';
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { AiOpsTab, DEFAULT_PROVIDER_SENTINEL } from './ai-ops-tab';
import { GovernanceTab } from './governance-tab';
import { HealthTab } from './health-tab';
import { OpsCommandPalette } from './ops-command-palette';
import { OverviewAnalyticsTab } from './overview-analytics-tab';
import { PlansBillingTab } from './plans-billing-tab';
import { PlatformSetupTab } from './platform-setup-tab';
import { SupportRescueTab } from './support-rescue-tab';
import { TenantDetailDrawer } from './tenant-detail-drawer';
import { TenantsTab } from './tenants-tab';
import { TriageQueuesTab } from './triage-queues-tab';
import { WhatsAppOpsTab } from './whatsapp-ops-tab';
import type {
  AiUsageResponse,
  AnalyticsResponse,
  BillingConfigResponse,
  BillingPlanConfigItem,
  BillingTrialConfigState,
  CronJobName,
  CronRunResponse,
  DataDeletionRequestItem,
  FlowRunDetailResponse,
  HealthResponse,
  MessagingFailuresResponse,
  PlatformAdminItem,
  PlatformConfigView,
  PlatformSettingsState,
  PortalDebuggerResponse,
  QueuesResponse,
  SocialWatchdogResponse,
  SuperAdminAuditLogItem,
  SuperAdminTab,
  SupportUsersResponse,
  TemplateSyncResponse,
  TenantItem,
  WhatsAppDetailsResponse,
} from './types';

const TENANTS_PAGE_SIZE = 50;
const VALID_TABS = new Set<SuperAdminTab>([
  'overview',
  'tenants',
  'plans',
  'whatsapp',
  'ai',
  'queues',
  'support',
  'governance',
  'health',
  'platform',
]);

export function SuperAdminClient({
  operatorEmail,
}: {
  operatorEmail: string | null;
}) {
  const t = useTranslations('SuperAdmin');
  const { refreshBrand } = useBrandActions();
  const [tab, setTab] = useState<SuperAdminTab>('overview');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [isApplePlatform, setIsApplePlatform] = useState(false);
  const [drawerAccountId, setDrawerAccountId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
      const plat = typeof navigator !== 'undefined' ? navigator.platform : '';
      setIsApplePlatform(/Mac|iPhone|iPad|iPod/i.test(`${plat} ${ua}`));
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Overview analytics state
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);

  // Tenants state
  const [tenants, setTenants] = useState<TenantItem[]>([]);
  const [totalTenants, setTotalTenants] = useState(0);
  const [tenantsOffset, setTenantsOffset] = useState(0);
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
  const [waSyncingTemplates, setWaSyncingTemplates] = useState(false);
  const [lastTemplateSync, setLastTemplateSync] =
    useState<TemplateSyncResponse | null>(null);
  const [socialWatchdog, setSocialWatchdog] =
    useState<SocialWatchdogResponse | null>(null);
  const [socialWatchdogLoading, setSocialWatchdogLoading] = useState(false);

  // Triage & Queues state
  const [queues, setQueues] = useState<QueuesResponse | null>(null);
  const [queuesLoading, setQueuesLoading] = useState(false);
  const [failures, setFailures] = useState<MessagingFailuresResponse | null>(
    null
  );
  const [failuresLoading, setFailuresLoading] = useState(false);
  const [failureAccountId, setFailureAccountId] = useState('');
  const [failureCodeFilter, setFailureCodeFilter] = useState('');
  const [failureDays, setFailureDays] = useState('7');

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

  // Support Rescue state
  const [supportUsers, setSupportUsers] = useState<SupportUsersResponse | null>(
    null
  );
  const [supportUsersLoading, setSupportUsersLoading] = useState(false);
  const [supportUserQuery, setSupportUserQuery] = useState('');
  const [selectedPortalAccountId, setSelectedPortalAccountId] = useState('');
  const [portalDebug, setPortalDebug] = useState<PortalDebuggerResponse | null>(
    null
  );
  const [portalDebugLoading, setPortalDebugLoading] = useState(false);

  // Governance state
  const [platformSettings, setPlatformSettings] =
    useState<PlatformSettingsState | null>(null);
  const [platformAdmins, setPlatformAdmins] = useState<PlatformAdminItem[]>([]);
  const [superAuditLogs, setSuperAuditLogs] = useState<
    SuperAdminAuditLogItem[]
  >([]);
  const [gdprDeletions, setGdprDeletions] = useState<DataDeletionRequestItem[]>(
    []
  );
  const [governanceLoading, setGovernanceLoading] = useState(false);
  const [savingPlatformSettings, setSavingPlatformSettings] = useState(false);
  const [auditActionFilter, setAuditActionFilter] = useState('');
  const [auditAccountFilter, setAuditAccountFilter] = useState('');
  const [urlHydrated, setUrlHydrated] = useState(false);
  const [workspaceOptions, setWorkspaceOptions] = useState<TenantItem[]>([]);
  const [drawerRefreshKey, setDrawerRefreshKey] = useState(0);
  const [signingOut, setSigningOut] = useState(false);

  // Plans & Trial policy state
  const [billingConfig, setBillingConfig] =
    useState<BillingConfigResponse | null>(null);
  const [billingConfigLoading, setBillingConfigLoading] = useState(false);
  const [savingTrialConfig, setSavingTrialConfig] = useState(false);
  const [savingPlanTier, setSavingPlanTier] = useState<string | null>(null);

  // Platform setup / secrets config state
  const [platformConfig, setPlatformConfig] =
    useState<PlatformConfigView | null>(null);
  const [platformConfigLoading, setPlatformConfigLoading] = useState(false);
  const [savingPlatformConfig, setSavingPlatformConfig] = useState(false);
  const [generatingVapid, setGeneratingVapid] = useState(false);
  const [testingAiProvider, setTestingAiProvider] = useState<string | null>(
    null
  );

  const loadPlatformConfig = useCallback(async () => {
    setPlatformConfigLoading(true);
    try {
      const res = await fetch('/api/super-admin/platform-config', {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('loadFailed'));
        return;
      }
      setPlatformConfig(data as PlatformConfigView);
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setPlatformConfigLoading(false);
    }
  }, [t]);

  const handleSavePlatformConfig = async (
    payload: Record<string, unknown>
  ): Promise<boolean> => {
    setSavingPlatformConfig(true);
    try {
      const res = await fetch('/api/super-admin/platform-config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return false;
      }
      setPlatformConfig(data as PlatformConfigView);
      toast.success(t('platformConfigSaved'));
      if ('branding' in payload) {
        void refreshBrand();
      }
      void loadHealth();
      if (tab === 'ai') void loadAiUsage();
      return true;
    } catch {
      toast.error(t('saveFailed'));
      return false;
    } finally {
      setSavingPlatformConfig(false);
    }
  };

  const handleGenerateVapid = async () => {
    setGeneratingVapid(true);
    try {
      const res = await fetch(
        '/api/super-admin/platform-config/vapid/generate',
        { method: 'POST' }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return;
      }
      setPlatformConfig(data as PlatformConfigView);
      toast.success(t('vapidGeneratedToast'));
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setGeneratingVapid(false);
    }
  };

  const handleTestAiProvider = async (
    provider: 'gemini' | 'openai' | 'anthropic'
  ) => {
    setTestingAiProvider(provider);
    try {
      const res = await fetch('/api/super-admin/platform-config/test-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          ...(aiModelOverride.trim() ? { model: aiModelOverride.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('aiTestFailed'));
        return;
      }
      toast.success(
        t('aiTestSuccess', {
          provider: data.provider,
          model: data.model,
          ms: data.latency_ms,
        })
      );
    } catch {
      toast.error(t('aiTestFailed'));
    } finally {
      setTestingAiProvider(null);
    }
  };

  const loadBillingConfig = useCallback(async () => {
    setBillingConfigLoading(true);
    try {
      const res = await fetch('/api/super-admin/billing-config', {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('loadFailed'));
        return;
      }
      setBillingConfig(data as BillingConfigResponse);
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setBillingConfigLoading(false);
    }
  }, [t]);

  const handleSaveTrialDefaults = async (trial: BillingTrialConfigState) => {
    setSavingTrialConfig(true);
    try {
      const res = await fetch('/api/super-admin/billing-config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trial }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return;
      }
      setBillingConfig(data as BillingConfigResponse);
      toast.success(t('trialConfigSaved'));
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setSavingTrialConfig(false);
    }
  };

  const handleSavePlanTier = async (plan: BillingPlanConfigItem) => {
    setSavingPlanTier(plan.id);
    try {
      const res = await fetch('/api/super-admin/billing-config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return;
      }
      setBillingConfig(data as BillingConfigResponse);
      toast.success(t('planConfigSaved'));
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setSavingPlanTier(null);
    }
  };

  const handleSaveAllPlans = async (plans: BillingPlanConfigItem[]) => {
    setSavingPlanTier('all');
    try {
      const res = await fetch('/api/super-admin/billing-config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plans }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return;
      }
      setBillingConfig(data as BillingConfigResponse);
      toast.success(t('planConfigSaved'));
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setSavingPlanTier(null);
    }
  };

  const loadAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    try {
      const res = await fetch('/api/super-admin/analytics?days=30&msgDays=14', {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('loadFailed'));
        return;
      }
      setAnalytics(data as AnalyticsResponse);
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setAnalyticsLoading(false);
    }
  }, [t]);

  const loadWorkspaceOptions = useCallback(async () => {
    try {
      const res = await fetch('/api/super-admin/tenants?limit=200&offset=0', {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();
      const list = (data.tenants ?? []) as TenantItem[];
      setWorkspaceOptions(list);
      setSelectedWaAccountId((prev) => prev || list[0]?.id || '');
      setSelectedPortalAccountId((prev) => prev || list[0]?.id || '');
    } catch {
      // non-fatal selector hydration
    }
  }, []);

  const loadTenants = useCallback(async () => {
    setTenantsLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (tierFilter !== 'all') params.set('tier', tierFilter);
      params.set('limit', String(TENANTS_PAGE_SIZE));
      params.set('offset', String(tenantsOffset));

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
      setTotalTenants(
        typeof data.total_count === 'number' ? data.total_count : list.length
      );
      setSelectedWaAccountId((prev) => prev || list[0]?.id || '');
      setSelectedPortalAccountId((prev) => prev || list[0]?.id || '');
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setTenantsLoading(false);
    }
  }, [search, statusFilter, tierFilter, tenantsOffset, t]);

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

  const loadSocialWatchdog = useCallback(async () => {
    setSocialWatchdogLoading(true);
    try {
      const res = await fetch(
        '/api/super-admin/social/accounts?expiringWithinDays=7',
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('loadFailed'));
        return;
      }
      setSocialWatchdog(data as SocialWatchdogResponse);
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setSocialWatchdogLoading(false);
    }
  }, [t]);

  const loadQueues = useCallback(async () => {
    setQueuesLoading(true);
    try {
      const res = await fetch('/api/super-admin/queues', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('loadFailed'));
        return;
      }
      setQueues(data as QueuesResponse);
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setQueuesLoading(false);
    }
  }, [t]);

  const loadFailures = useCallback(async () => {
    setFailuresLoading(true);
    try {
      const params = new URLSearchParams();
      if (failureAccountId) params.set('accountId', failureAccountId);
      if (failureCodeFilter.trim())
        params.set('code', failureCodeFilter.trim());
      params.set('days', failureDays || '7');
      const res = await fetch(
        `/api/super-admin/messaging/failures?${params.toString()}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('loadFailed'));
        return;
      }
      setFailures(data as MessagingFailuresResponse);
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setFailuresLoading(false);
    }
  }, [failureAccountId, failureCodeFilter, failureDays, t]);

  const loadSupportUsers = useCallback(async () => {
    setSupportUsersLoading(true);
    try {
      const params = new URLSearchParams();
      if (supportUserQuery.trim()) params.set('q', supportUserQuery.trim());
      const res = await fetch(
        `/api/super-admin/support/users?${params.toString()}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('loadFailed'));
        return;
      }
      setSupportUsers(data as SupportUsersResponse);
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setSupportUsersLoading(false);
    }
  }, [supportUserQuery, t]);

  const loadPortalDebug = useCallback(
    async (acctId: string) => {
      if (!acctId) return;
      setPortalDebugLoading(true);
      try {
        const res = await fetch(`/api/super-admin/support/portals/${acctId}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error || t('loadFailed'));
          return;
        }
        setPortalDebug(data as PortalDebuggerResponse);
      } catch {
        toast.error(t('loadFailed'));
      } finally {
        setPortalDebugLoading(false);
      }
    },
    [t]
  );

  const loadGovernance = useCallback(async () => {
    setGovernanceLoading(true);
    try {
      const auditParams = new URLSearchParams({ limit: '50' });
      if (auditActionFilter) auditParams.set('action', auditActionFilter);
      if (auditAccountFilter) {
        auditParams.set('accountId', auditAccountFilter);
      }

      const [settingsRes, adminsRes, auditRes, deletionsRes] =
        await Promise.all([
          fetch('/api/super-admin/platform-settings', { cache: 'no-store' }),
          fetch('/api/super-admin/admins', { cache: 'no-store' }),
          fetch(`/api/super-admin/audit-logs?${auditParams.toString()}`, {
            cache: 'no-store',
          }),
          fetch('/api/super-admin/compliance/deletions', {
            cache: 'no-store',
          }),
        ]);
      const [settingsData, adminsData, auditData, deletionsData] =
        await Promise.all([
          settingsRes.json(),
          adminsRes.json(),
          auditRes.json(),
          deletionsRes.json(),
        ]);
      if (settingsRes.ok && settingsData.settings) {
        setPlatformSettings(settingsData.settings as PlatformSettingsState);
      }
      if (adminsRes.ok && Array.isArray(adminsData.admins)) {
        setPlatformAdmins(adminsData.admins as PlatformAdminItem[]);
      }
      if (auditRes.ok && Array.isArray(auditData.logs)) {
        setSuperAuditLogs(auditData.logs as SuperAdminAuditLogItem[]);
      }
      if (deletionsRes.ok && Array.isArray(deletionsData.requests)) {
        setGdprDeletions(deletionsData.requests as DataDeletionRequestItem[]);
      }
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setGovernanceLoading(false);
    }
  }, [auditActionFilter, auditAccountFilter, t]);

  // Hydrate initial ?tab= & ?account= from URL once on mount, plus load lightweight rail badges.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const urlTab = params.get('tab') as SuperAdminTab | null;
        if (urlTab && VALID_TABS.has(urlTab)) {
          setTab(urlTab);
        }
        const urlAccount = params.get('account')?.trim();
        if (urlAccount) {
          setDrawerAccountId(urlAccount);
        }
      }
      setUrlHydrated(true);
      void loadHealth();
      void loadWorkspaceOptions();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep URL query params (?tab= & ?account=) shareable without triggering server navigation.
  useEffect(() => {
    if (!urlHydrated || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (tab === 'overview') params.delete('tab');
    else params.set('tab', tab);
    if (drawerAccountId) params.set('account', drawerAccountId);
    else params.delete('account');
    const qs = params.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    window.history.replaceState(null, '', nextUrl);
  }, [tab, drawerAccountId, urlHydrated]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadTenants();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadTenants]);

  useEffect(() => {
    if (!urlHydrated) return;
    const timer = setTimeout(() => {
      if (tab === 'overview') {
        void loadAnalytics();
      } else if (tab === 'plans') {
        void loadBillingConfig();
        void loadPlatformConfig();
      } else if (tab === 'whatsapp') {
        if (selectedWaAccountId) {
          void loadWhatsApp(selectedWaAccountId, false);
        }
        void loadSocialWatchdog();
      } else if (tab === 'ai') {
        void loadAiUsage();
        void loadPlatformConfig();
      } else if (tab === 'queues') {
        void loadQueues();
      } else if (tab === 'health') {
        void loadHealth();
      } else if (tab === 'platform') {
        void loadPlatformConfig();
      } else if (tab === 'support') {
        if (selectedPortalAccountId) {
          void loadPortalDebug(selectedPortalAccountId);
        }
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [
    urlHydrated,
    tab,
    selectedWaAccountId,
    selectedPortalAccountId,
    loadAnalytics,
    loadBillingConfig,
    loadPlatformConfig,
    loadWhatsApp,
    loadSocialWatchdog,
    loadAiUsage,
    loadQueues,
    loadHealth,
    loadPortalDebug,
  ]);

  useEffect(() => {
    if (!urlHydrated || tab !== 'queues') return;
    const delay = failureCodeFilter.trim() ? 250 : 0;
    const timer = setTimeout(() => {
      void loadFailures();
    }, delay);
    return () => clearTimeout(timer);
  }, [urlHydrated, tab, failureCodeFilter, loadFailures]);

  useEffect(() => {
    if (!urlHydrated || tab !== 'support') return;
    const delay = supportUserQuery.trim() ? 250 : 0;
    const timer = setTimeout(() => {
      void loadSupportUsers();
    }, delay);
    return () => clearTimeout(timer);
  }, [urlHydrated, tab, supportUserQuery, loadSupportUsers]);

  useEffect(() => {
    if (!urlHydrated || tab !== 'governance') return;
    const timer = setTimeout(() => {
      void loadGovernance();
    }, 0);
    return () => clearTimeout(timer);
  }, [urlHydrated, tab, loadGovernance]);

  const openEditTenant = (tenant: TenantItem) => {
    setEditingTenant(tenant);
    setEditStatus(tenant.subscription_status);
    setEditTier(tenant.plan_tier);
    setEditSeats(String(tenant.seat_limit));
    const parsedPeriodEnd = parseDateValue(tenant.current_period_end);
    setEditPeriodEnd(
      parsedPeriodEnd ? dateToIsoDateString(parsedPeriodEnd) : ''
    );
    setEditAiLimit(
      tenant.ai_monthly_token_limit != null
        ? String(tenant.ai_monthly_token_limit)
        : ''
    );
  };

  const handleSaveTenant = async () => {
    if (!editingTenant) return;
    let aiLimit: number | null = null;
    if (editAiLimit.trim()) {
      const parsedLimit = Number(editAiLimit.trim());
      if (
        !Number.isFinite(parsedLimit) ||
        parsedLimit < 0 ||
        !Number.isInteger(parsedLimit)
      ) {
        toast.error(t('invalidAiLimit'));
        return;
      }
      aiLimit = parsedLimit;
    }

    const savedId = editingTenant.id;
    setSavingTenant(true);
    try {
      const seats = Math.max(1, Math.floor(Number(editSeats) || 1));
      const parsedPeriod = editPeriodEnd.trim()
        ? parseDateValue(editPeriodEnd.trim())
        : null;
      if (parsedPeriod) {
        parsedPeriod.setHours(23, 59, 59, 999);
      }
      const periodIso = parsedPeriod ? parsedPeriod.toISOString() : null;

      const res = await fetch(`/api/super-admin/tenants/${savedId}`, {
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
      if (drawerAccountId === savedId) {
        setDrawerRefreshKey((k) => k + 1);
      }
      await Promise.all([
        loadTenants(),
        loadAnalytics(),
        loadWorkspaceOptions(),
      ]);
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setSavingTenant(false);
    }
  };

  const handleExtendTrial = async (
    accountId: string,
    currentPeriodEnd: string | null
  ) => {
    const nowMs = Date.now();
    const currentMs = currentPeriodEnd ? Date.parse(currentPeriodEnd) : 0;
    const baseMs =
      Number.isFinite(currentMs) && currentMs > nowMs ? currentMs : nowMs;
    const nextEnd = new Date(baseMs + 7 * 86_400_000).toISOString();

    try {
      const res = await fetch(`/api/super-admin/tenants/${accountId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription_status: 'trialing',
          current_period_end: nextEnd,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return;
      }
      toast.success(t('trialExtended7d'));
      if (drawerAccountId === accountId) {
        setDrawerRefreshKey((k) => k + 1);
      }
      await Promise.all([
        loadTenants(),
        loadAnalytics(),
        loadWorkspaceOptions(),
      ]);
    } catch {
      toast.error(t('saveFailed'));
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
      if (drawerAccountId === selectedWaAccountId) {
        setDrawerRefreshKey((k) => k + 1);
      }
      await Promise.all([
        loadWhatsApp(selectedWaAccountId, true),
        loadWorkspaceOptions(),
      ]);
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setWaSaving(false);
    }
  };

  const handleToggleWaMirror = async (next: boolean) => {
    if (!selectedWaAccountId) return;
    if (!waDetails?.configured) {
      setWaMirrorMedia(next);
      return;
    }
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
      if (drawerAccountId === selectedWaAccountId) {
        setDrawerRefreshKey((k) => k + 1);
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
      if (drawerAccountId === selectedWaAccountId) {
        setDrawerRefreshKey((k) => k + 1);
      }
      await Promise.all([
        loadWhatsApp(selectedWaAccountId, false),
        loadWorkspaceOptions(),
      ]);
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setWaSaving(false);
    }
  };

  const handleSyncTemplates = async (seedStarters: boolean) => {
    if (!selectedWaAccountId) return;
    setWaSyncingTemplates(true);
    try {
      const res = await fetch(
        `/api/super-admin/whatsapp/${selectedWaAccountId}/sync-templates`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ seedStarters }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return;
      }
      const syncResult = data as TemplateSyncResponse;
      setLastTemplateSync(syncResult);
      const hasPartialErrors =
        syncResult.success === false ||
        (syncResult.sync?.errors?.length ?? 0) > 0 ||
        (syncResult.starters?.failed?.length ?? 0) > 0;
      if (hasPartialErrors) {
        toast.warning(t('templatesSyncedPartial'));
      } else {
        toast.success(t('templatesSynced'));
      }
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setWaSyncingTemplates(false);
    }
  };

  const handleQueueAction = async (
    kind:
      | 'social_post'
      | 'broadcast'
      | 'flow_run'
      | 'automation_pending'
      | 'webhook_endpoint',
    id: string,
    action: string
  ) => {
    try {
      const res = await fetch(`/api/super-admin/queues/${kind}/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return;
      }
      toast.success(t('queueActionSuccess'));
      await loadQueues();
    } catch {
      toast.error(t('saveFailed'));
    }
  };

  const handleRunCron = async (
    job: CronJobName
  ): Promise<CronRunResponse | null> => {
    try {
      const res = await fetch('/api/super-admin/crons/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return null;
      }
      toast.success(t('cronRunSuccess', { job }));
      return data as CronRunResponse;
    } catch {
      toast.error(t('saveFailed'));
      return null;
    }
  };

  const handleInspectFlowRun = async (
    id: string
  ): Promise<FlowRunDetailResponse | null> => {
    try {
      const res = await fetch(`/api/super-admin/queues/flow-runs/${id}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('loadFailed'));
        return null;
      }
      return data as FlowRunDetailResponse;
    } catch {
      toast.error(t('loadFailed'));
      return null;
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

  const handleRescueUser = async (payload: Record<string, unknown>) => {
    try {
      const res = await fetch('/api/super-admin/support/users/rescue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return null;
      }
      toast.success(t('rescueSuccess'));
      await Promise.all([
        loadSupportUsers(),
        loadTenants(),
        loadWorkspaceOptions(),
      ]);
      return data as { invite_url?: string; expires_at?: string };
    } catch {
      toast.error(t('saveFailed'));
      return null;
    }
  };

  const handleInjectTestLead = async (payload: {
    source: string;
    name: string;
    phone: string;
    configuration?: string;
    budget_max?: number;
  }) => {
    if (!selectedPortalAccountId) return;
    try {
      const res = await fetch(
        `/api/super-admin/support/portals/${selectedPortalAccountId}/test-lead`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return;
      }
      toast.success(t('testLeadInjected'));
      await loadPortalDebug(selectedPortalAccountId);
    } catch {
      toast.error(t('saveFailed'));
    }
  };

  const handleSavePlatformSettings = async (
    patch: Partial<PlatformSettingsState>
  ): Promise<boolean> => {
    setSavingPlatformSettings(true);
    try {
      const res = await fetch('/api/super-admin/platform-settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return false;
      }
      setPlatformSettings(data.settings as PlatformSettingsState);
      toast.success(t('platformSettingsSaved'));
      await loadGovernance();
      return true;
    } catch {
      toast.error(t('saveFailed'));
      return false;
    } finally {
      setSavingPlatformSettings(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = '/login';
    } catch {
      toast.error(t('saveFailed'));
      setSigningOut(false);
    }
  };

  const handleAddAdmin = async (
    adminEmail: string,
    note: string
  ): Promise<boolean> => {
    try {
      const res = await fetch('/api/super-admin/admins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminEmail, note: note || null }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return false;
      }
      toast.success(t('adminAdded'));
      await loadGovernance();
      return true;
    } catch {
      toast.error(t('saveFailed'));
      return false;
    }
  };

  const handleRemoveAdmin = async (targetUserId: string) => {
    try {
      const res = await fetch(
        `/api/super-admin/admins?userId=${encodeURIComponent(targetUserId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('saveFailed'));
        return;
      }
      toast.success(t('adminRemoved'));
      await loadGovernance();
    } catch {
      toast.error(t('saveFailed'));
    }
  };

  const queueBadgeCount = queues
    ? queues.counts.social_posts +
      queues.counts.broadcasts +
      queues.counts.flow_runs +
      queues.counts.automation_pending +
      queues.counts.webhook_endpoints
    : health?.queue_summary
      ? health.queue_summary.stalled_flow_runs +
        health.queue_summary.failed_flow_runs +
        health.queue_summary.disabled_webhooks +
        health.queue_summary.degraded_webhooks +
        health.queue_summary.stuck_broadcasts +
        health.queue_summary.failed_broadcasts +
        health.queue_summary.overdue_automations +
        health.queue_summary.failed_social_posts
      : 0;

  const unlinkedBadgeCount = supportUsers?.unlinked_count ?? 0;

  type NavItem = {
    id: SuperAdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeCount?: number;
  };

  const navGroups: Array<{ groupLabel: string; items: NavItem[] }> = [
    {
      groupLabel: t('navGroupOperations'),
      items: [
        { id: 'overview', label: t('tabOverview'), icon: BarChart3 },
        { id: 'tenants', label: t('tabTenants'), icon: Building2 },
        { id: 'plans', label: t('tabPlans'), icon: CreditCard },
        {
          id: 'support',
          label: t('tabSupport'),
          icon: LifeBuoy,
          badgeCount: unlinkedBadgeCount,
        },
      ],
    },
    {
      groupLabel: t('navGroupMessaging'),
      items: [
        { id: 'whatsapp', label: t('tabWhatsApp'), icon: MessageSquare },
        {
          id: 'queues',
          label: t('tabQueues'),
          icon: AlertOctagon,
          badgeCount: queueBadgeCount,
        },
        { id: 'ai', label: t('tabAi'), icon: Bot },
      ],
    },
    {
      groupLabel: t('navGroupSystem'),
      items: [
        { id: 'platform', label: t('tabPlatform'), icon: SlidersHorizontal },
        { id: 'health', label: t('tabHealth'), icon: Activity },
        { id: 'governance', label: t('tabGovernance'), icon: Shield },
      ],
    },
  ];

  const navItems: NavItem[] = navGroups.flatMap((g) => g.items);

  const openWhatsAppForAccount = (accountId: string) => {
    setSelectedWaAccountId(accountId);
    setLastTemplateSync(null);
    setTab('whatsapp');
  };

  return (
    <div className="bg-background min-h-screen">
      {/* Top Ops Header */}
      <header className="border-border bg-card sticky top-0 z-30 border-b">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="bg-primary/10 text-primary flex size-9 items-center justify-center rounded-xl">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <h1 className="text-foreground text-base font-bold tracking-tight sm:text-lg">
                {t('title')}
              </h1>
              <p className="text-muted-foreground text-xs">
                {t('subtitle', { email: operatorEmail ?? 'operator' })}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ModeToggle className="h-11 w-11 md:h-11 md:w-11 lg:h-9 lg:w-9" />

            <Button
              variant="outline"
              size="sm"
              onClick={() => setPaletteOpen(true)}
              aria-label={t('quickJumpBtn')}
              className="text-muted-foreground min-h-11 gap-1.5 lg:min-h-8"
            >
              <Search className="size-3.5" />
              <span>{t('quickJumpBtn')}</span>
              <kbd className="bg-muted text-foreground hidden rounded px-1.5 py-0.5 font-mono text-[10px] sm:inline-block">
                {isApplePlatform ? '⌘K' : 'Ctrl K'}
              </kbd>
            </Button>

            <Link
              href="/dashboard"
              className={cn(
                buttonVariants({ variant: 'outline', size: 'sm' }),
                'min-h-11 lg:min-h-8'
              )}
            >
              <ArrowLeft className="mr-1.5 size-4" />
              {t('backToCrm')}
            </Link>

            <Button
              variant="ghost"
              size="sm"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
              className="min-h-11 lg:min-h-8"
            >
              {signingOut ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : (
                <LogOut className="mr-1.5 size-4" />
              )}
              {t('signOut')}
            </Button>
          </div>
        </div>

        {/* Mobile / Tablet horizontal nav */}
        <div className="border-border flex gap-1 overflow-x-auto border-t px-4 py-2 lg:hidden">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={cn(
                  'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors lg:min-h-0',
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                <Icon className="size-3.5" />
                <span>{item.label}</span>
                {item.badgeCount != null && item.badgeCount > 0 && (
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[10px] leading-none font-semibold tabular-nums',
                      active
                        ? 'bg-primary-foreground/20 text-primary-foreground'
                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    )}
                  >
                    {item.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      <div className="mx-auto flex max-w-[1600px] gap-6 px-4 py-6 sm:px-6">
        {/* Desktop Left Rail */}
        <aside className="hidden w-60 shrink-0 lg:block">
          <nav className="sticky top-24 space-y-5">
            {navGroups.map((group) => (
              <div key={group.groupLabel} className="space-y-1">
                <p className="text-muted-foreground px-3 text-[11px] font-semibold tracking-wider uppercase">
                  {group.groupLabel}
                </p>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors',
                        active
                          ? 'bg-primary/10 text-primary'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon className="size-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badgeCount != null && item.badgeCount > 0 && (
                        <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[11px] leading-none font-semibold text-amber-600 tabular-nums dark:text-amber-400">
                          {item.badgeCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </aside>

        {/* Active View Content */}
        <main className="min-w-0 flex-1">
          {tab === 'overview' && (
            <OverviewAnalyticsTab
              analytics={analytics}
              loading={analyticsLoading}
              onRefresh={() => void loadAnalytics()}
              onOpenDrawer={(id) => setDrawerAccountId(id)}
              onExtendTrial={handleExtendTrial}
            />
          )}

          {tab === 'tenants' && (
            <TenantsTab
              tenants={tenants}
              totalCount={totalTenants}
              limit={TENANTS_PAGE_SIZE}
              offset={tenantsOffset}
              loading={tenantsLoading}
              search={search}
              statusFilter={statusFilter}
              tierFilter={tierFilter}
              onSearchChange={(val) => {
                setTenantsOffset(0);
                setSearch(val);
              }}
              onStatusFilterChange={(val) => {
                setTenantsOffset(0);
                setStatusFilter(val);
              }}
              onTierFilterChange={(val) => {
                setTenantsOffset(0);
                setTierFilter(val);
              }}
              onOffsetChange={setTenantsOffset}
              onRefresh={() => void loadTenants()}
              onOpenDrawer={(id) => setDrawerAccountId(id)}
              onOpenWhatsApp={openWhatsAppForAccount}
              onEditTenant={openEditTenant}
            />
          )}

          {tab === 'plans' && (
            <PlansBillingTab
              config={billingConfig}
              loading={billingConfigLoading}
              savingTrial={savingTrialConfig}
              savingTier={savingPlanTier}
              onRefresh={() => {
                void loadBillingConfig();
                void loadPlatformConfig();
              }}
              onSaveTrial={(trial) => void handleSaveTrialDefaults(trial)}
              onSavePlan={(plan) => void handleSavePlanTier(plan)}
              onSaveAllPlans={(plans) => void handleSaveAllPlans(plans)}
              platformConfig={platformConfig}
              savingPlatformConfig={savingPlatformConfig}
              onSavePlatformConfig={handleSavePlatformConfig}
            />
          )}

          {tab === 'whatsapp' && (
            <WhatsAppOpsTab
              tenants={workspaceOptions.length > 0 ? workspaceOptions : tenants}
              selectedWaAccountId={selectedWaAccountId}
              onSelectAccount={(id) => {
                setSelectedWaAccountId(id);
                setLastTemplateSync(null);
              }}
              waDetails={waDetails}
              waLoading={waLoading}
              waProbing={waProbing}
              waSaving={waSaving}
              waSyncingTemplates={waSyncingTemplates}
              lastTemplateSync={lastTemplateSync}
              socialWatchdog={socialWatchdog}
              socialWatchdogLoading={socialWatchdogLoading}
              waPhoneId={waPhoneId}
              onWaPhoneIdChange={setWaPhoneId}
              waWabaId={waWabaId}
              onWaWabaIdChange={setWaWabaId}
              waAccessToken={waAccessToken}
              onWaAccessTokenChange={setWaAccessToken}
              waVerifyToken={waVerifyToken}
              onWaVerifyTokenChange={setWaVerifyToken}
              waPin={waPin}
              onWaPinChange={setWaPin}
              waMirrorMedia={waMirrorMedia}
              onToggleWaMirror={(v) => void handleToggleWaMirror(v)}
              onRunProbe={() => void loadWhatsApp(selectedWaAccountId, true)}
              onSaveWhatsApp={() => void handleSaveWhatsApp()}
              onDeleteWhatsApp={() => void handleDeleteWhatsApp()}
              onSyncTemplates={(seed) => void handleSyncTemplates(seed)}
              onRefreshSocialWatchdog={() => void loadSocialWatchdog()}
              onOpenDrawer={(id) => setDrawerAccountId(id)}
            />
          )}

          {tab === 'ai' && (
            <AiOpsTab
              aiUsage={aiUsage}
              aiLoading={aiLoading}
              aiProviderOverride={aiProviderOverride}
              onAiProviderOverrideChange={setAiProviderOverride}
              aiModelOverride={aiModelOverride}
              onAiModelOverrideChange={setAiModelOverride}
              savingAiSettings={savingAiSettings}
              onSaveAiSettings={() => void handleSaveAiSettings()}
              platformConfig={platformConfig}
              savingPlatformConfig={savingPlatformConfig}
              onSavePlatformConfig={handleSavePlatformConfig}
              onTestAiProvider={handleTestAiProvider}
              testingAiProvider={testingAiProvider}
            />
          )}

          {tab === 'queues' && (
            <TriageQueuesTab
              tenants={workspaceOptions.length > 0 ? workspaceOptions : tenants}
              queues={queues}
              queuesLoading={queuesLoading}
              failures={failures}
              failuresLoading={failuresLoading}
              failureAccountId={failureAccountId}
              failureCodeFilter={failureCodeFilter}
              failureDays={failureDays}
              onFailureAccountChange={setFailureAccountId}
              onFailureCodeChange={setFailureCodeFilter}
              onFailureDaysChange={setFailureDays}
              onRefreshAll={() =>
                void Promise.all([loadQueues(), loadFailures()])
              }
              onQueueAction={handleQueueAction}
              onRunCron={handleRunCron}
              onInspectFlowRun={handleInspectFlowRun}
              onOpenDrawer={(id) => setDrawerAccountId(id)}
            />
          )}

          {tab === 'support' && (
            <SupportRescueTab
              tenants={workspaceOptions.length > 0 ? workspaceOptions : tenants}
              supportUsers={supportUsers}
              supportUsersLoading={supportUsersLoading}
              userQuery={supportUserQuery}
              onUserQueryChange={setSupportUserQuery}
              onSearchUsers={() => void loadSupportUsers()}
              onRescueUser={handleRescueUser}
              selectedPortalAccountId={selectedPortalAccountId}
              onSelectPortalAccount={setSelectedPortalAccountId}
              portalDebug={portalDebug}
              portalDebugLoading={portalDebugLoading}
              onRefreshPortalDebug={() =>
                void loadPortalDebug(selectedPortalAccountId)
              }
              onInjectTestLead={handleInjectTestLead}
            />
          )}

          {tab === 'governance' && (
            <GovernanceTab
              tenants={workspaceOptions.length > 0 ? workspaceOptions : tenants}
              settings={platformSettings}
              admins={platformAdmins}
              auditLogs={superAuditLogs}
              auditActionFilter={auditActionFilter}
              auditAccountFilter={auditAccountFilter}
              onAuditActionFilterChange={setAuditActionFilter}
              onAuditAccountFilterChange={setAuditAccountFilter}
              deletions={gdprDeletions}
              loading={governanceLoading}
              savingSettings={savingPlatformSettings}
              onRefresh={() => void loadGovernance()}
              onSaveSettings={handleSavePlatformSettings}
              onAddAdmin={handleAddAdmin}
              onRemoveAdmin={handleRemoveAdmin}
              onOpenDrawer={(id) => setDrawerAccountId(id)}
            />
          )}

          {tab === 'platform' && (
            <PlatformSetupTab
              config={platformConfig}
              loading={platformConfigLoading}
              saving={savingPlatformConfig}
              generatingVapid={generatingVapid}
              onRefresh={() => void loadPlatformConfig()}
              onSave={handleSavePlatformConfig}
              onGenerateVapid={handleGenerateVapid}
            />
          )}

          {tab === 'health' && (
            <HealthTab
              health={health}
              loading={healthLoading}
              onOpenQueues={() => setTab('queues')}
            />
          )}
        </main>
      </div>

      {/* ⌘K Global Quick-Jump */}
      <OpsCommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        initialTenants={
          workspaceOptions.length > 0 ? workspaceOptions : tenants
        }
        onOpenDrawer={(id) => setDrawerAccountId(id)}
        onOpenWhatsApp={openWhatsAppForAccount}
        onEditTenant={openEditTenant}
      />

      {/* Workspace 360° Slide-Over Drawer */}
      <TenantDetailDrawer
        accountId={drawerAccountId}
        refreshKey={drawerRefreshKey}
        onClose={() => setDrawerAccountId(null)}
        onOpenWhatsApp={openWhatsAppForAccount}
        onEditTenant={openEditTenant}
        onExtendTrial={handleExtendTrial}
        onTenantMutated={async () => {
          await Promise.all([
            loadTenants(),
            loadAnalytics(),
            loadWorkspaceOptions(),
          ]);
        }}
      />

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
                <div className="flex items-center justify-between gap-2">
                  <Label>{t('seatLimitLabel')}</Label>
                  {billingConfig?.plans.find((p) => p.id === editTier) && (
                    <button
                      type="button"
                      className="text-primary text-[11px] hover:underline"
                      onClick={() => {
                        const match = billingConfig.plans.find(
                          (p) => p.id === editTier
                        );
                        if (match) setEditSeats(String(match.seat_limit));
                      }}
                    >
                      {t('applyTierSeatLimit', {
                        seats:
                          billingConfig.plans.find((p) => p.id === editTier)
                            ?.seat_limit ?? 3,
                      })}
                    </button>
                  )}
                </div>
                <Input
                  type="number"
                  min={1}
                  value={editSeats}
                  onChange={(e) => setEditSeats(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t('periodEndLabel')}</Label>
                <DatePicker value={editPeriodEnd} onChange={setEditPeriodEnd} />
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
