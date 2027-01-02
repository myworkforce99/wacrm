'use client';

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { isNetworkError, useOnlineStatus } from '@/hooks/use-online-status';
import { formatCurrency, formatINR, formatINRRange } from '@/lib/currency';
import { formatTime } from '@/lib/date';
import {
  Users,
  Calendar,
  Zap,
  Coins,
  Trophy,
  MessageSquare,
  MessageCircle,
  Phone,
  Pencil,
  Eye,
  RotateCw,
  Building2,
  CalendarCheck,
  Car,
  Sparkles,
  AlertTriangle,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';

import { Task } from '@/types';

import {
  loadActivity,
  loadConversationsSeries,
  loadMetrics,
  loadPipelineDonut,
  loadResponseTime,
  loadSourceRoi,
  getFollowupsDueCount,
} from '@/lib/dashboard/queries';
import type {
  ActivityItem,
  ConversationsSeriesPoint,
  DashboardScope,
  MetricsBundle,
  PipelineDonutData,
  ResponseTimeSummary,
  SourceRoiRow,
} from '@/lib/dashboard/types';

import {
  PageBanner,
  IllustratedEmptyState,
  EmptyIllustration,
} from '@/components/visuals';
import { useCan } from '@/hooks/use-can';
import { Skeleton, SkeletonCard } from '@/components/dashboard/skeleton';
import { MetricCard } from '@/components/dashboard/metric-card';
import { TasksWidget } from '@/components/dashboard/tasks-widget';
import { QuickActions } from '@/components/dashboard/quick-actions';
import { ConversationsChart } from '@/components/dashboard/conversations-chart';
import { PipelineDonut } from '@/components/dashboard/pipeline-donut';
import { LeadSourceRoi } from '@/components/dashboard/lead-source-roi';
import { ResponseTimeChart } from '@/components/dashboard/response-time-chart';
import { ActivityFeed } from '@/components/dashboard/activity-feed';
import { AgencyLaunchChecklist } from '@/components/onboarding/agency-launch-checklist';
import { SourceBadge } from '@/components/ui/source-badge';
import { StatusBadge } from '@/components/ui/status-badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { avatarColorForName, initialsForName } from '@/lib/avatar-color';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import {
  getAgentAssignedContactIds,
  buildAgentContactFilter,
} from '@/lib/contacts/agent-scoping';

type RangeDays = 7 | 30 | 90;

interface DashboardLead {
  id: string;
  name?: string;
  phone?: string;
  contact_tags?: { tags?: { name?: string } }[];
  lead_details?: {
    location_preference?: string;
    budget_min?: number;
    budget_max?: number;
    configuration_preference?: string[];
    source?: string;
  } | null;
  deals?: { status?: string; pipeline_stages?: { name?: string } }[];
}

interface DashboardVisit {
  id: string;
  contact_id?: string | null;
  property_id?: string | null;
  scheduled_at: string;
  status: string;
  pickup_required?: boolean;
  pickup_location?: string | null;
  contacts?: { name?: string; phone?: string };
  properties?: { title?: string; location?: string };
}

export default function DashboardPage() {
  return (
    <Suspense fallback={null}>
      <DashboardPageInner />
    </Suspense>
  );
}

function DashboardPageInner() {
  const t = useTranslations('Dashboard.page');
  const tOffline = useTranslations('OfflinePage');
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    defaultCurrency,
    profile,
    user,
    loading: authLoading,
    profileLoading,
    accountStatus,
    accountRole,
    canManageMembers: isManager,
  } = useAuth();
  const isOnline = useOnlineStatus();
  const isViewOnly = useCan('view-only');
  const canEditSettings = useCan('edit-settings');
  const isAgentScoped = accountRole === 'agent';
  const loadSeqRef = useRef(0);

  const agentUserId = user?.id;
  const profileId = profile?.id;
  const scope = useMemo<DashboardScope | undefined>(
    () =>
      !profileLoading && isAgentScoped && agentUserId
        ? { agentUserId, profileId }
        : undefined,
    [profileLoading, isAgentScoped, agentUserId, profileId]
  );

  useEffect(() => {
    const notice = searchParams.get('notice');
    if (notice === 'team_admin_only') {
      toast.info(t('teamAdminOnlyNotice'));
      router.replace('/dashboard', { scroll: false });
    } else if (notice === 'integrations_admin_only') {
      toast.info(t('integrationsAdminOnlyNotice'));
      router.replace('/dashboard', { scroll: false });
    } else if (notice === 'growth_tools_restricted') {
      toast.info(t('growthToolsRestrictedNotice'));
      router.replace('/dashboard', { scroll: false });
    }
  }, [searchParams, router, t]);

  const [metrics, setMetrics] = useState<MetricsBundle | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(true);

  const [followups, setFollowups] = useState<{
    count: number;
    overdue: number;
  } | null>(null);

  const [range, setRange] = useState<RangeDays>(30);
  const [series, setSeries] = useState<
    Record<RangeDays, ConversationsSeriesPoint[] | null>
  >({
    7: null,
    30: null,
    90: null,
  });
  const [seriesLoading, setSeriesLoading] = useState(true);

  const [pipeline, setPipeline] = useState<PipelineDonutData | null>(null);
  const [pipelineLoading, setPipelineLoading] = useState(true);

  const [responseTime, setResponseTime] = useState<ResponseTimeSummary | null>(
    null
  );
  const [responseTimeLoading, setResponseTimeLoading] = useState(true);

  const [activity, setActivity] = useState<ActivityItem[] | null>(null);
  const [activityLoading, setActivityLoading] = useState(true);

  const [recentLeads, setRecentLeads] = useState<DashboardLead[]>([]);
  const [recentLeadsLoading, setRecentLeadsLoading] = useState(true);

  const [todayVisits, setTodayVisits] = useState<DashboardVisit[]>([]);
  const [todayVisitsLoading, setTodayVisitsLoading] = useState(true);

  const [todayTasks, setTodayTasks] = useState<Task[]>([]);
  const [todayTasksLoading, setTodayTasksLoading] = useState(true);

  const [sourceRoi, setSourceRoi] = useState<SourceRoiRow[] | null>(null);
  const [sourceRoiLoading, setSourceRoiLoading] = useState(true);

  const [hotLeadsCount, setHotLeadsCount] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadAll = useCallback(() => {
    // Wait until auth & profile role finish resolving so Owner/Admin accounts
    // never flash agent-only queries on initial mount.
    if (authLoading || profileLoading || !agentUserId) return;

    const seq = ++loadSeqRef.current;
    const isStale = () => loadSeqRef.current !== seq;

    // When offline or when account permissions failed to resolve, don't
    // fire doomed Supabase queries or trap the dashboard in infinite
    // loading skeletons; settle cleanly and auto-reload on reconnect.
    if (!isOnline || accountStatus === 'error') {
      setMetricsLoading(false);
      setSeriesLoading(false);
      setPipelineLoading(false);
      setSourceRoiLoading(false);
      setResponseTimeLoading(false);
      setActivityLoading(false);
      setRecentLeadsLoading(false);
      setTodayVisitsLoading(false);
      setTodayTasksLoading(false);
      return;
    }

    const logQueryFailure = (label: string, err: unknown) => {
      const logFn = isNetworkError(err) ? console.warn : console.error;
      logFn(label, err);
    };

    const db = createClient();

    void loadMetrics(db, scope)
      .then((m) => {
        if (!isStale()) setMetrics(m);
      })
      .catch((err) => logQueryFailure('[dashboard] metrics failed:', err))
      .finally(() => {
        if (!isStale()) setMetricsLoading(false);
      });

    void getFollowupsDueCount(db, scope)
      .then((f) => {
        if (!isStale()) setFollowups(f);
      })
      .catch((err) => logQueryFailure('[dashboard] followups failed:', err));

    void loadConversationsSeries(db, 30, scope)
      .then((s) => {
        if (!isStale()) setSeries((prev) => ({ ...prev, 30: s }));
      })
      .catch((err) => logQueryFailure('[dashboard] series failed:', err))
      .finally(() => {
        if (!isStale()) setSeriesLoading(false);
      });

    void loadPipelineDonut(db, scope)
      .then((p) => {
        if (!isStale()) setPipeline(p);
      })
      .catch((err) => logQueryFailure('[dashboard] pipeline failed:', err))
      .finally(() => {
        if (!isStale()) setPipelineLoading(false);
      });

    void loadSourceRoi(db, scope)
      .then((r) => {
        if (!isStale()) setSourceRoi(r);
      })
      .catch((err) => logQueryFailure('[dashboard] source ROI failed:', err))
      .finally(() => {
        if (!isStale()) setSourceRoiLoading(false);
      });

    void loadResponseTime(db, scope)
      .then((r) => {
        if (!isStale()) setResponseTime(r);
      })
      .catch((err) => logQueryFailure('[dashboard] response time failed:', err))
      .finally(() => {
        if (!isStale()) setResponseTimeLoading(false);
      });

    void loadActivity(db, 50, !isAgentScoped, scope)
      .then((a) => {
        if (!isStale()) setActivity(a);
      })
      .catch((err) => logQueryFailure('[dashboard] activity failed:', err))
      .finally(() => {
        if (!isStale()) setActivityLoading(false);
      });

    // Hot leads count via tags lookup (scoped for individual agents)
    void (async () => {
      try {
        const { data: tag } = await db
          .from('tags')
          .select('id')
          .eq('name', 'hot-lead')
          .maybeSingle();

        if (tag?.id) {
          let tagCountQ = db
            .from('contact_tags')
            .select('contact_id', { count: 'exact', head: true })
            .eq('tag_id', tag.id);
          if (isAgentScoped && agentUserId) {
            const assignedIds = await getAgentAssignedContactIds(
              db,
              agentUserId,
              profileId
            );
            const scopedContactsQ = db
              .from('contacts')
              .select('id')
              .or(buildAgentContactFilter(agentUserId, profileId, assignedIds));
            const { data: scopedRows } = await scopedContactsQ;
            const allowedIds = (scopedRows ?? []).map((r) => r.id);
            if (allowedIds.length === 0) {
              if (!isStale()) setHotLeadsCount(0);
              return;
            }
            tagCountQ = tagCountQ.in('contact_id', allowedIds);
          }
          const { count, error } = await tagCountQ;
          if (!error && count !== null && !isStale()) setHotLeadsCount(count);
        }
      } catch (err) {
        logQueryFailure('[dashboard] hot leads count error:', err);
      }
    })();

    // Recent leads
    void (async () => {
      try {
        let recentLeadsQuery = db
          .from('contacts')
          .select(
            '*, lead_details(*), deals(status, pipeline_stages!deals_stage_id_fkey(name)), contact_tags(tags(name))'
          )
          .order('created_at', { ascending: false })
          .order('created_at', { referencedTable: 'deals', ascending: false })
          .limit(6);

        if (isAgentScoped && agentUserId) {
          const assignedIds = await getAgentAssignedContactIds(
            db,
            agentUserId,
            profileId
          );
          const filter = buildAgentContactFilter(
            agentUserId,
            profileId,
            assignedIds
          );
          recentLeadsQuery = recentLeadsQuery.or(filter);
        }

        const { data, error } = await recentLeadsQuery;
        if (error) logQueryFailure('[dashboard] recent leads failed:', error);
        else if (!isStale()) setRecentLeads(data || []);
      } catch (err) {
        logQueryFailure('[dashboard] recent leads error:', err);
      } finally {
        if (!isStale()) setRecentLeadsLoading(false);
      }
    })();

    // Today's site visits
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    void (async () => {
      try {
        const { data, error } = await db
          .from('site_visits')
          .select(
            '*, contacts(name, phone, user_id), properties(title, location), tasks(id, assigned_to)'
          )
          .gte('scheduled_at', todayStart.toISOString())
          .lte('scheduled_at', todayEnd.toISOString())
          .order('scheduled_at', { ascending: true });

        if (error) {
          logQueryFailure('[dashboard] today visits failed:', error);
        } else {
          let visits =
            (data as unknown as (DashboardVisit & {
              contacts?: { name?: string; phone?: string; user_id?: string };
              tasks?:
                | { id: string; assigned_to?: string }
                | { id: string; assigned_to?: string }[];
            })[]) || [];

          if (isAgentScoped && agentUserId) {
            const assignedIds = await getAgentAssignedContactIds(
              db,
              agentUserId,
              profileId
            );
            visits = visits.filter((v) => {
              const task = Array.isArray(v.tasks) ? v.tasks[0] : v.tasks;
              if (
                task?.assigned_to === agentUserId ||
                (profileId && task?.assigned_to === profileId)
              ) {
                return true;
              }
              if (
                v.contacts?.user_id === agentUserId ||
                (profileId && v.contacts?.user_id === profileId)
              ) {
                return true;
              }
              if (v.contact_id && assignedIds.includes(v.contact_id)) {
                return true;
              }
              return false;
            });
          }
          if (!isStale()) setTodayVisits(visits);
        }
      } catch (err) {
        logQueryFailure('[dashboard] today visits error:', err);
      } finally {
        if (!isStale()) setTodayVisitsLoading(false);
      }
    })();

    // Today's tasks (tasks.assigned_to stores auth.users.id, not profiles.id)
    const tasksUrl =
      isAgentScoped && agentUserId
        ? `/api/tasks?due_today=true&assigned_to=${agentUserId}`
        : '/api/tasks?due_today=true';

    fetch(tasksUrl)
      .then((r) => r.json())
      .then((d) => {
        if (!isStale()) setTodayTasks(d.tasks || []);
      })
      .catch((e) => logQueryFailure('[dashboard] tasks failed:', e))
      .finally(() => {
        if (!isStale()) setTodayTasksLoading(false);
      });
  }, [
    authLoading,
    profileLoading,
    accountStatus,
    isOnline,
    isAgentScoped,
    agentUserId,
    profileId,
    scope,
  ]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleRefresh = async () => {
    if (!isOnline) {
      toast.error(tOffline('title'));
      return;
    }
    setIsRefreshing(true);
    loadAll();
    setTimeout(() => {
      setIsRefreshing(false);
      toast.success(t('refresh'));
    }, 600);
  };

  const handleRangeChange = useCallback(
    (r: RangeDays) => {
      setRange(r);
      if (series[r] !== null) return;
      if (!isOnline) {
        setSeriesLoading(false);
        return;
      }
      setSeriesLoading(true);
      const db = createClient();
      loadConversationsSeries(db, r, scope)
        .then((s) => setSeries((prev) => ({ ...prev, [r]: s })))
        .catch((err) => {
          const logFn = isNetworkError(err) ? console.warn : console.error;
          logFn('[dashboard] series failed:', err);
        })
        .finally(() => setSeriesLoading(false));
    },
    [series, scope, isOnline]
  );

  const handleVisitStatusChange = async (
    visitId: string,
    newStatus: 'completed' | 'no_show'
  ) => {
    // Optimistic update
    setTodayVisits((prev) =>
      prev.map((v) => (v.id === visitId ? { ...v, status: newStatus } : v))
    );

    const db = createClient();
    const { error } = await db
      .from('site_visits')
      .update({ status: newStatus })
      .eq('id', visitId);

    if (error) {
      console.error('Failed to update site visit:', error);
      toast.error(t('visitUpdateFailed'));
      loadAll();
    } else {
      toast.success(t('visitUpdated'));
    }
  };

  const firstName = profile?.full_name?.split(' ')[0] || '';
  const currentHour = new Date().getHours();
  const greetingText =
    currentHour < 12
      ? t('greeting')
      : currentHour < 17
        ? t('greetingAfternoon')
        : t('greetingEvening');

  // Compute completed & upcoming visits count for today
  const completedVisitsCount = todayVisits.filter(
    (v) => v.status === 'completed'
  ).length;
  const upcomingVisitsCount = todayVisits.filter(
    (v) => v.status === 'pending' || v.status === 'confirmed'
  ).length;
  const messagesDelta =
    (metrics?.messagesSentToday.current ?? 0) -
    (metrics?.messagesSentToday.previous ?? 0);

  return (
    <div className="space-y-6">
      <AgencyLaunchChecklist onSampleDataChanged={loadAll} />

      <PageBanner
        variant="dashboard-welcome"
        title={
          <h2 className="text-foreground text-2xl font-semibold">
            <span className="flex flex-wrap items-center gap-2.5">
              <span>
                {greetingText + (firstName ? `, ${firstName}` : '')} 👋
              </span>
              {accountStatus === 'ready' ? (
                <span
                  className={cn(
                    'rounded-full px-2.5 py-0.5 text-xs font-semibold tracking-wide uppercase',
                    isManager
                      ? 'border-primary/30 bg-primary/10 text-primary border dark:border-blue-400/30 dark:bg-blue-500/15 dark:text-blue-300'
                      : 'border-muted bg-muted/60 text-muted-foreground border'
                  )}
                >
                  {isManager
                    ? t('teamView')
                    : isAgentScoped
                      ? t('agentView')
                      : t('viewerView')}
                </span>
              ) : null}
            </span>
          </h2>
        }
        description={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {t('pipelineSubtitlePrefix')}{' '}
            {hotLeadsCount > 0 ? (
              <Link
                href="/contacts?tag=hot-lead"
                className="text-primary hover:text-primary/80 inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline dark:text-blue-400"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                <span>{t('hotLeadsNotice', { count: hotLeadsCount })}</span>
              </Link>
            ) : null}
          </span>
        }
        action={
          <div className="flex flex-wrap items-center gap-3">
            {!metricsLoading && metrics && (
              <Link
                href={canEditSettings ? '/settings?tab=whatsapp' : '/inbox'}
                className={cn(
                  'inline-flex min-h-11 items-center gap-2 px-1 py-1 text-xs font-medium transition-opacity hover:opacity-80 md:min-h-0',
                  metrics.whatsappConnected && metrics.whatsappFailed24h === 0
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-amber-700 dark:text-amber-300'
                )}
              >
                {metrics.whatsappConnected &&
                metrics.whatsappFailed24h === 0 ? (
                  <span
                    className="size-2 shrink-0 rounded-full bg-emerald-500"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertTriangle className="size-3.5 shrink-0" />
                )}
                <span>
                  {metrics.whatsappConnected
                    ? metrics.whatsappFailed24h > 0
                      ? t('whatsappFailedCount', {
                          count: metrics.whatsappFailed24h,
                        })
                      : t('whatsappHealthConnected')
                    : t('whatsappHealthDisconnected')}
                </span>
              </Link>
            )}
            <button
              type="button"
              onClick={handleRefresh}
              title={t('refresh')}
              aria-label={t('refresh')}
              className="text-muted-foreground hover:bg-muted hover:text-foreground border-border bg-card inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors motion-reduce:transition-none md:min-h-[38px]"
            >
              <RotateCw
                className={cn(
                  'h-3.5 w-3.5',
                  isRefreshing && 'text-primary animate-spin'
                )}
              />
              <span className="hidden sm:inline">{t('refresh')}</span>
            </button>
          </div>
        }
      />

      {/* Situational Awareness KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {metricsLoading ? (
          Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)
        ) : (
          <>
            <MetricCard
              title={t('activeLeads')}
              value={String(metrics?.activeConversations.current ?? 0)}
              icon={Users}
              iconBgClassName="bg-blue-500/10 text-blue-600 dark:text-blue-400"
              backdropMotif="active-leads"
              href="/contacts"
              subtitle={t('activeConversationsSubtitle', {
                count: metrics?.activeConversations.current ?? 0,
              })}
            />

            <MetricCard
              title={t('siteVisitsToday')}
              value={String(todayVisits.length)}
              icon={Calendar}
              iconBgClassName="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              backdropMotif="site-visits"
              href="/site-visits"
              subtitle={
                todayVisits.length > 0
                  ? t('siteVisitsSubtitle', {
                      completed: completedVisitsCount,
                      scheduled: upcomingVisitsCount,
                    })
                  : t('noVisitsToday')
              }
            />

            <MetricCard
              title={t('actionItems')}
              value={String(followups?.count ?? 0)}
              icon={Zap}
              iconBgClassName={
                (followups?.overdue ?? 0) > 0
                  ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
              }
              backdropMotif="action-items"
              href="/contacts"
              subtitle={
                (followups?.overdue ?? 0) > 0
                  ? t('overdueCount', { count: followups?.overdue ?? 0 })
                  : t('allCaughtUp')
              }
              subtitleClassName={
                (followups?.overdue ?? 0) > 0
                  ? 'text-red-600 dark:text-red-400 font-medium'
                  : 'text-emerald-600 dark:text-emerald-400 font-medium'
              }
            />

            <MetricCard
              title={t('openDealsValue')}
              value={
                defaultCurrency === 'INR'
                  ? formatINR(metrics?.openDealsValue ?? 0)
                  : formatCurrency(
                      metrics?.openDealsValue ?? 0,
                      defaultCurrency
                    )
              }
              icon={Coins}
              iconBgClassName="bg-teal-500/10 text-teal-600 dark:text-teal-400"
              backdropMotif="open-deals"
              href="/pipelines"
              subtitle={t('openDeals', { count: metrics?.openDealsCount ?? 0 })}
            />

            <MetricCard
              title={t('wonDealsThisMonth')}
              value={
                defaultCurrency === 'INR'
                  ? formatINR(metrics?.wonDealsValue30d ?? 0)
                  : formatCurrency(
                      metrics?.wonDealsValue30d ?? 0,
                      defaultCurrency
                    )
              }
              icon={Trophy}
              iconBgClassName="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              backdropMotif="win-rate"
              href="/pipelines"
              subtitle={
                (metrics?.wonCommission30d ?? 0) > 0
                  ? (metrics?.pendingCommission ?? 0) > 0
                    ? t('wonDealsWithCommissionAndPendingSubtitle', {
                        count: metrics?.wonDealsCount30d ?? 0,
                        commission:
                          defaultCurrency === 'INR'
                            ? formatINR(metrics?.wonCommission30d ?? 0)
                            : formatCurrency(
                                metrics?.wonCommission30d ?? 0,
                                defaultCurrency
                              ),
                        pending:
                          defaultCurrency === 'INR'
                            ? formatINR(metrics?.pendingCommission ?? 0)
                            : formatCurrency(
                                metrics?.pendingCommission ?? 0,
                                defaultCurrency
                              ),
                      })
                    : t('wonDealsWithCommissionSubtitle', {
                        count: metrics?.wonDealsCount30d ?? 0,
                        commission:
                          defaultCurrency === 'INR'
                            ? formatINR(metrics?.wonCommission30d ?? 0)
                            : formatCurrency(
                                metrics?.wonCommission30d ?? 0,
                                defaultCurrency
                              ),
                      })
                  : (metrics?.pendingCommission ?? 0) > 0
                    ? t('wonDealsPendingSubtitle', {
                        count: metrics?.wonDealsCount30d ?? 0,
                        pending:
                          defaultCurrency === 'INR'
                            ? formatINR(metrics?.pendingCommission ?? 0)
                            : formatCurrency(
                                metrics?.pendingCommission ?? 0,
                                defaultCurrency
                              ),
                      })
                    : t('wonDealsSubtitle', {
                        count: metrics?.wonDealsCount30d ?? 0,
                        lost: metrics?.lostDealsCount30d ?? 0,
                      })
              }
              subtitleClassName={
                (metrics?.wonDealsCount30d ?? 0) > 0
                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                  : undefined
              }
            />

            <MetricCard
              title={t('messagesSentToday')}
              value={String(metrics?.messagesSentToday.current ?? 0)}
              icon={MessageSquare}
              iconBgClassName="bg-teal-500/10 text-teal-600 dark:text-teal-400"
              backdropMotif="messages-sent"
              href="/inbox"
              delta={{
                sign: messagesDelta,
                label:
                  messagesDelta === 0
                    ? t('noChange', { suffix: t('vsYesterday') })
                    : `${messagesDelta > 0 ? '+' : ''}${messagesDelta} ${t('vsYesterday')}`,
              }}
            />
          </>
        )}
      </div>

      {/* Quick actions bar */}
      <QuickActions />

      {/* Main operational view: Recent Leads & Visits/Tasks */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent Leads Widget */}
        <div className="flex min-h-0 flex-col lg:col-span-2">
          <div className="border-border bg-card flex-1 rounded-xl border p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="text-primary h-4 w-4" />
                <h3 className="text-foreground text-sm font-semibold sm:text-base">
                  {t('recentLeads')}
                </h3>
              </div>
              <Link
                href="/contacts"
                className="text-primary hover:text-primary/80 inline-flex min-h-11 items-center text-xs font-medium hover:underline sm:min-h-0 sm:text-sm dark:text-blue-400"
              >
                {t('viewAll')}
              </Link>
            </div>

            <div className="flex flex-col">
              {recentLeadsLoading ? (
                <div className="space-y-3 py-4">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={i}
                      className="border-border flex items-center gap-3 border-b py-3 last:border-0"
                    >
                      <div className="bg-muted h-9 w-9 animate-pulse rounded-full" />
                      <div className="flex-1 space-y-1.5">
                        <div className="bg-muted h-4 w-1/3 animate-pulse rounded" />
                        <div className="bg-muted h-3 w-1/2 animate-pulse rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : recentLeads.length === 0 ? (
                <div className="text-muted-foreground flex flex-col items-center justify-center py-8 text-center">
                  <EmptyIllustration
                    variant="recent-leads-empty"
                    className="mb-2 h-20 md:h-24"
                  />
                  <p className="text-foreground text-sm font-medium">
                    {t('noRecentLeads')}
                  </p>
                  <p className="text-muted-foreground/80 mt-1 max-w-sm text-xs">
                    {t('noRecentLeadsHint')}
                  </p>
                  <Link
                    href="/contacts"
                    className="text-primary mt-3 inline-flex min-h-11 items-center text-xs font-semibold hover:underline sm:min-h-0 dark:text-blue-400"
                  >
                    {t('addLead')}
                  </Link>
                </div>
              ) : (
                recentLeads.map((lead) => {
                  const isHot = lead.contact_tags?.some(
                    (tagItem) => tagItem.tags?.name === 'hot-lead'
                  );
                  const location =
                    lead.lead_details?.location_preference || t('noLocation');

                  const min = lead.lead_details?.budget_min;
                  const max = lead.lead_details?.budget_max;
                  const budgetFormatted =
                    defaultCurrency === 'INR'
                      ? formatINRRange(min, max)
                      : !min && !max
                        ? t('noBudget')
                        : min && !max
                          ? formatCurrency(min, defaultCurrency)
                          : !min && max
                            ? formatCurrency(max, defaultCurrency)
                            : `${formatCurrency(min as number, defaultCurrency)} - ${formatCurrency(max as number, defaultCurrency)}`;

                  const source = lead.lead_details?.source || 'manual';
                  const stageName =
                    lead.deals?.[0]?.pipeline_stages?.name || 'New';
                  const configs = lead.lead_details?.configuration_preference;

                  return (
                    <div
                      key={lead.id}
                      className="border-border hover:bg-muted/30 -mx-2 flex flex-col gap-3 rounded-lg border-b p-3 transition-colors last:border-0 sm:mx-0 sm:flex-row sm:items-center"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <Avatar className="h-9 w-9 shrink-0">
                          <AvatarFallback
                            className="text-sm font-medium text-white"
                            style={{
                              background: avatarColorForName(lead.name),
                            }}
                          >
                            {initialsForName(lead.name)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link
                              href={`/contacts?contactId=${lead.id}`}
                              className="text-foreground hover:text-primary truncate text-sm font-semibold hover:underline"
                            >
                              {lead.name || 'Unknown'}
                            </Link>
                            {isHot && (
                              <span className="rounded-full border border-red-500/30 bg-red-500/10 px-1.5 py-0.5 text-[9px] font-bold text-red-600 uppercase dark:text-red-400">
                                {t('hotBadge')}
                              </span>
                            )}
                            {configs && configs.length > 0 && (
                              <span className="bg-secondary text-secondary-foreground rounded px-1.5 py-0.5 text-[10px] font-medium">
                                {configs.join(', ')}
                              </span>
                            )}
                          </div>
                          <p className="text-muted-foreground mt-0.5 truncate text-xs">
                            {location} · {budgetFormatted}
                          </p>
                        </div>
                      </div>

                      <div className="border-border/40 flex shrink-0 items-center justify-between gap-2 border-t pt-1 sm:justify-end sm:border-t-0 sm:pt-0">
                        <div className="flex items-center gap-1.5">
                          <SourceBadge source={source} />
                          <StatusBadge status={stageName} />
                        </div>

                        <div className="flex items-center gap-1 pl-2">
                          {lead.phone && (
                            <a
                              href={`tel:${lead.phone}`}
                              title={t('call')}
                              aria-label={t('call')}
                              className="hover:bg-muted text-muted-foreground inline-flex h-11 w-11 items-center justify-center rounded-lg transition-colors hover:text-emerald-600 sm:h-8 sm:w-8"
                            >
                              <Phone className="h-4 w-4" />
                            </a>
                          )}
                          <Link
                            href={`/inbox?contactId=${lead.id}`}
                            title={t('chat')}
                            aria-label={t('chat')}
                            className="hover:bg-muted text-muted-foreground hover:text-primary inline-flex h-11 w-11 items-center justify-center rounded-lg transition-colors sm:h-8 sm:w-8"
                          >
                            <MessageCircle className="h-4 w-4" />
                          </Link>
                          <Link
                            href={`/contacts?contactId=${lead.id}`}
                            title={
                              isViewOnly ? t('viewContact') : t('editContact')
                            }
                            aria-label={
                              isViewOnly ? t('viewContact') : t('editContact')
                            }
                            className="hover:bg-muted text-muted-foreground hover:text-foreground inline-flex h-11 w-11 items-center justify-center rounded-lg transition-colors sm:h-8 sm:w-8"
                          >
                            {isViewOnly ? (
                              <Eye className="h-4 w-4" />
                            ) : (
                              <Pencil className="h-4 w-4" />
                            )}
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right column: Today's Visits & Tasks */}
        <div className="flex flex-col gap-6 lg:col-span-1">
          {/* Today's Visits Widget */}
          <div className="border-border bg-card rounded-xl border p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarCheck className="h-4 w-4 text-emerald-500" />
                <h3 className="text-foreground text-sm font-semibold">
                  {t('todayVisits')}
                </h3>
              </div>
              <Link
                href="/site-visits"
                className="text-primary hover:text-primary/80 inline-flex min-h-11 items-center text-xs font-medium hover:underline sm:min-h-0 dark:text-blue-400"
              >
                {t('viewAll')}
              </Link>
            </div>

            <div className="flex flex-col space-y-3">
              {todayVisitsLoading ? (
                <div className="space-y-2.5 py-2">
                  <Skeleton className="h-14 w-full rounded-lg" />
                  <Skeleton className="h-14 w-full rounded-lg" />
                </div>
              ) : todayVisits.length === 0 ? (
                <IllustratedEmptyState
                  variant="todays-visits"
                  title={t('noVisitsToday')}
                  action={
                    !isViewOnly
                      ? {
                          label: `+ ${t('scheduleVisit')}`,
                          href: '/site-visits',
                        }
                      : undefined
                  }
                  className="min-h-40 py-4"
                />
              ) : (
                todayVisits.map((v) => {
                  const time = formatTime(v.scheduled_at);
                  const isActionable =
                    v.status === 'pending' || v.status === 'confirmed';

                  return (
                    <div
                      key={v.id}
                      className="border-border hover:bg-muted/30 -mx-1 flex flex-col gap-2 rounded-lg border-b p-2.5 transition-colors last:border-0 sm:mx-0"
                    >
                      <div className="flex items-center gap-3">
                        <div className="bg-primary/10 border-primary/20 min-w-[54px] shrink-0 rounded-lg border px-2 py-1 text-center dark:border-blue-400/30 dark:bg-blue-500/15">
                          <div className="text-primary text-[8px] font-bold tracking-wider uppercase dark:text-blue-300">
                            {t('today')}
                          </div>
                          <div className="text-primary text-xs font-bold tabular-nums dark:text-blue-300">
                            {time}
                          </div>
                        </div>

                        <div className="min-w-0 flex-1">
                          <Link
                            href={
                              v.contact_id
                                ? `/contacts?contactId=${v.contact_id}`
                                : '/site-visits'
                            }
                            className="text-foreground hover:text-primary block truncate text-xs font-semibold hover:underline sm:text-sm"
                          >
                            {v.contacts?.name || 'Client'}
                          </Link>
                          <p className="text-muted-foreground mt-0.5 flex items-center gap-1 truncate text-xs">
                            <Building2 className="text-muted-foreground h-3 w-3 shrink-0" />
                            <span>
                              {v.properties?.title || 'Property visit'}
                            </span>
                          </p>
                        </div>

                        <div className="shrink-0">
                          <StatusBadge status={v.status} />
                        </div>
                      </div>

                      {v.pickup_required && (
                        <div className="flex items-center gap-1.5 rounded bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          <Car className="h-3 w-3" />
                          <span className="truncate">
                            {t('pickup', {
                              location: v.pickup_location || 'Requested',
                            })}
                          </span>
                        </div>
                      )}

                      {!isViewOnly && isActionable && (
                        <div className="mt-1 flex items-center justify-end gap-1.5">
                          <button
                            onClick={() =>
                              handleVisitStatusChange(v.id, 'completed')
                            }
                            className="cursor-pointer rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
                          >
                            {t('completeVisit')}
                          </button>
                          <button
                            onClick={() =>
                              handleVisitStatusChange(v.id, 'no_show')
                            }
                            className="cursor-pointer rounded border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] font-semibold text-red-700 transition-colors hover:bg-red-500/20 dark:text-red-300"
                          >
                            {t('noShowVisit')}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Today's Tasks Widget */}
          <div
            id="tasks"
            className="border-border bg-card flex min-h-[300px] flex-1 flex-col rounded-xl border shadow-sm"
          >
            <TasksWidget
              initialTasks={todayTasks}
              initialLoading={todayTasksLoading}
            />
          </div>
        </div>
      </div>

      {/* Pipeline & Lead Source ROI Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="h-full lg:col-span-3">
          <LeadSourceRoi
            rows={sourceRoi}
            loading={sourceRoiLoading}
            currency={defaultCurrency}
            canManageIntegrations={canEditSettings}
          />
        </div>
        <div className="h-full lg:col-span-2">
          <PipelineDonut
            data={pipeline}
            loading={pipelineLoading}
            currency={defaultCurrency}
          />
        </div>
      </div>

      {/* Messaging & SLA Analytics Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="h-full lg:col-span-3">
          <ConversationsChart
            series={series}
            loading={seriesLoading}
            range={range}
            onRangeChange={handleRangeChange}
          />
        </div>
        <div className="h-full lg:col-span-2">
          <ResponseTimeChart
            data={responseTime}
            loading={responseTimeLoading}
          />
        </div>
      </div>

      {/* Recent activity feed */}
      <div className="grid grid-cols-1">
        <div className="flex min-h-0 flex-col">
          <ActivityFeed items={activity} loading={activityLoading} />
        </div>
      </div>
    </div>
  );
}
