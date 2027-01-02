'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  AlertOctagon,
  CheckCircle2,
  Eye,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  StopCircle,
  Webhook,
  XCircle,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatDateTime } from '@/lib/date';
import { EmptyIllustration } from '@/components/visuals';
import type {
  CronJobName,
  CronRunResponse,
  FlowRunDetailResponse,
  MessagingFailuresResponse,
  QueuesResponse,
  TenantItem,
} from './types';

interface TriageQueuesTabProps {
  tenants: TenantItem[];
  queues: QueuesResponse | null;
  queuesLoading: boolean;
  failures: MessagingFailuresResponse | null;
  failuresLoading: boolean;
  failureAccountId: string;
  failureCodeFilter: string;
  failureDays: string;
  onFailureAccountChange: (val: string) => void;
  onFailureCodeChange: (val: string) => void;
  onFailureDaysChange: (val: string) => void;
  onRefreshAll: () => void;
  onQueueAction: (
    kind:
      | 'social_post'
      | 'broadcast'
      | 'flow_run'
      | 'automation_pending'
      | 'webhook_endpoint',
    id: string,
    action: string
  ) => Promise<void>;
  onRunCron: (job: CronJobName) => Promise<CronRunResponse | null>;
  onInspectFlowRun: (id: string) => Promise<FlowRunDetailResponse | null>;
  onOpenDrawer: (accountId: string) => void;
}

const CRON_JOBS: CronJobName[] = [
  'site-visits',
  'social-posts',
  'stale-leads',
  'weekly-report',
  'automations',
  'flows',
];

const CRON_JOB_PATHS: Record<CronJobName, string> = {
  'site-visits': '/api/cron/site-visits',
  'social-posts': '/api/cron/social-posts',
  'stale-leads': '/api/cron/stale-leads',
  'weekly-report': '/api/cron/weekly-report',
  automations: '/api/automations/cron',
  flows: '/api/flows/cron',
};

export function TriageQueuesTab({
  tenants,
  queues,
  queuesLoading,
  failures,
  failuresLoading,
  failureAccountId,
  failureCodeFilter,
  failureDays,
  onFailureAccountChange,
  onFailureCodeChange,
  onFailureDaysChange,
  onRefreshAll,
  onQueueAction,
  onRunCron,
  onInspectFlowRun,
  onOpenDrawer,
}: TriageQueuesTabProps) {
  const t = useTranslations('SuperAdmin');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [runningCron, setRunningCron] = useState<CronJobName | null>(null);
  const [lastCronResult, setLastCronResult] = useState<CronRunResponse | null>(
    null
  );
  const [flowDetail, setFlowDetail] = useState<FlowRunDetailResponse | null>(
    null
  );
  const [flowDetailLoading, setFlowDetailLoading] = useState(false);
  const [confirmForceEndRun, setConfirmForceEndRun] = useState<{
    id: string;
    accountName: string;
    flowName: string;
  } | null>(null);

  const handleAction = async (
    kind:
      | 'social_post'
      | 'broadcast'
      | 'flow_run'
      | 'automation_pending'
      | 'webhook_endpoint',
    id: string,
    action: string
  ) => {
    const key = `${kind}:${id}:${action}`;
    setBusyKey(key);
    try {
      await onQueueAction(kind, id, action);
    } finally {
      setBusyKey(null);
    }
  };

  const handleTriggerCron = async (job: CronJobName) => {
    setRunningCron(job);
    try {
      const res = await onRunCron(job);
      if (res) setLastCronResult(res);
    } finally {
      setRunningCron(null);
    }
  };

  const handleOpenFlowEvents = async (id: string) => {
    setFlowDetailLoading(true);
    try {
      const data = await onInspectFlowRun(id);
      if (data) setFlowDetail(data);
    } finally {
      setFlowDetailLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-foreground text-base font-semibold">
            {t('triageTitle')}
          </h2>
          <p className="text-muted-foreground text-xs">{t('triageDesc')}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onRefreshAll}
          disabled={queuesLoading || failuresLoading}
        >
          <RefreshCw
            className={`mr-1.5 size-3.5 ${queuesLoading || failuresLoading ? 'animate-spin' : ''}`}
          />
          {t('refresh')}
        </Button>
      </div>

      {/* Actionable Triage Queues */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertOctagon className="size-4 text-amber-500" />
            {t('queuesPanelTitle')}
          </CardTitle>
          <CardDescription>{t('queuesPanelDesc')}</CardDescription>
        </CardHeader>
        <CardContent>
          {queuesLoading && !queues ? (
            <div className="flex justify-center py-8">
              <Loader2 className="text-primary size-6 animate-spin" />
            </div>
          ) : !queues ? (
            <p className="text-muted-foreground text-sm">{t('loadFailed')}</p>
          ) : (
            <Tabs defaultValue="social_posts" className="w-full">
              <TabsList className="h-auto w-full flex-wrap justify-start gap-1">
                <TabsTrigger value="social_posts">
                  {t('queueTabSocial')} ({queues.counts.social_posts})
                </TabsTrigger>
                <TabsTrigger value="broadcasts">
                  {t('queueTabBroadcasts')} ({queues.counts.broadcasts})
                </TabsTrigger>
                <TabsTrigger value="flow_runs">
                  {t('queueTabFlowRuns')} ({queues.counts.flow_runs})
                </TabsTrigger>
                <TabsTrigger value="automations">
                  {t('queueTabAutomations')} ({queues.counts.automation_pending}
                  )
                </TabsTrigger>
                <TabsTrigger value="webhooks">
                  {t('queueTabWebhooks')} ({queues.counts.webhook_endpoints})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="social_posts" className="mt-4 space-y-2">
                {queues.social_posts.length === 0 ? (
                  <div className="flex flex-col items-center py-6 text-center">
                    <EmptyIllustration
                      variant="super-admin-empty"
                      className="mb-2 h-16 md:h-20"
                    />
                    <p className="text-muted-foreground text-sm">
                      {t('queueEmpty')}
                    </p>
                  </div>
                ) : (
                  queues.social_posts.map((post) => (
                    <div
                      key={post.id}
                      className="border-border flex flex-col justify-between gap-3 rounded-lg border p-3 text-xs sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenDrawer(post.account_id)}
                            className="text-foreground hover:text-primary font-semibold transition-colors"
                          >
                            {post.account_name}
                          </button>
                          <Badge variant="outline">{post.platform}</Badge>
                          <Badge
                            variant={
                              post.status === 'failed'
                                ? 'destructive'
                                : 'secondary'
                            }
                          >
                            {post.status}
                          </Badge>
                          <span className="text-muted-foreground">
                            {t('retryCountLabel', { count: post.retry_count })}
                          </span>
                        </div>
                        <p className="text-destructive truncate dark:text-red-400">
                          {post.failure_reason || t('noReasonRecorded')}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void handleAction('social_post', post.id, 'requeue')
                          }
                        >
                          {busyKey === `social_post:${post.id}:requeue` ? (
                            <Loader2 className="mr-1 size-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="mr-1 size-3.5" />
                          )}
                          {t('requeueBtn')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void handleAction(
                              'social_post',
                              post.id,
                              'reset_draft'
                            )
                          }
                        >
                          {t('resetDraftBtn')}
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </TabsContent>

              <TabsContent value="broadcasts" className="mt-4 space-y-2">
                {queues.broadcasts.length === 0 ? (
                  <p className="text-muted-foreground py-4 text-sm">
                    {t('queueEmpty')}
                  </p>
                ) : (
                  queues.broadcasts.map((bc) => (
                    <div
                      key={bc.id}
                      className="border-border flex flex-col justify-between gap-3 rounded-lg border p-3 text-xs sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenDrawer(bc.account_id)}
                            className="text-foreground hover:text-primary font-semibold transition-colors"
                          >
                            {bc.account_name}
                          </button>
                          <span className="text-muted-foreground">
                            · {bc.name} ({bc.template_name})
                          </span>
                          <Badge
                            variant={
                              bc.status === 'failed'
                                ? 'destructive'
                                : 'secondary'
                            }
                          >
                            {bc.status}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground">
                          {t('broadcastStats', {
                            sent: bc.sent_count,
                            total: bc.total_recipients,
                            failed: bc.failed_count,
                          })}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void handleAction('broadcast', bc.id, 'resume')
                          }
                        >
                          {busyKey === `broadcast:${bc.id}:resume` ? (
                            <Loader2 className="mr-1 size-3.5 animate-spin" />
                          ) : (
                            <Play className="mr-1 size-3.5" />
                          )}
                          {t('resumeBroadcastBtn')}
                        </Button>
                        {bc.status !== 'failed' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void handleAction(
                                'broadcast',
                                bc.id,
                                'mark_failed'
                              )
                            }
                          >
                            {t('markFailedBtn')}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </TabsContent>

              <TabsContent value="flow_runs" className="mt-4 space-y-2">
                {queues.flow_runs.length === 0 ? (
                  <p className="text-muted-foreground py-4 text-sm">
                    {t('queueEmpty')}
                  </p>
                ) : (
                  queues.flow_runs.map((run) => (
                    <div
                      key={run.id}
                      className="border-border flex flex-col justify-between gap-3 rounded-lg border p-3 text-xs sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenDrawer(run.account_id)}
                            className="text-foreground hover:text-primary font-semibold transition-colors"
                          >
                            {run.account_name}
                          </button>
                          <span className="text-muted-foreground">
                            · {run.flow_name || run.flow_id.slice(0, 8)}
                          </span>
                          <Badge
                            variant={
                              run.status === 'failed'
                                ? 'destructive'
                                : 'secondary'
                            }
                          >
                            {run.status}
                          </Badge>
                          {run.current_node_key && (
                            <code className="bg-muted rounded px-1.5 py-0.5 text-[11px]">
                              {run.current_node_key}
                            </code>
                          )}
                        </div>
                        <p className="text-muted-foreground">
                          {t('flowLastAdvanced', {
                            time: formatDateTime(
                              run.last_advanced_at,
                              'medium'
                            ),
                            reprompts: run.reprompt_count,
                          })}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={flowDetailLoading}
                          onClick={() => void handleOpenFlowEvents(run.id)}
                        >
                          <Eye className="mr-1 size-3.5" />
                          {t('inspectEventsBtn')}
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={busyKey !== null}
                          onClick={() =>
                            setConfirmForceEndRun({
                              id: run.id,
                              accountName: run.account_name,
                              flowName:
                                run.flow_name || run.flow_id.slice(0, 8),
                            })
                          }
                        >
                          {busyKey === `flow_run:${run.id}:force_end` ? (
                            <Loader2 className="mr-1 size-3.5 animate-spin" />
                          ) : (
                            <StopCircle className="mr-1 size-3.5" />
                          )}
                          {t('forceEndBtn')}
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </TabsContent>

              <TabsContent value="automations" className="mt-4 space-y-2">
                {queues.automation_pending.length === 0 ? (
                  <p className="text-muted-foreground py-4 text-sm">
                    {t('queueEmpty')}
                  </p>
                ) : (
                  queues.automation_pending.map((item) => (
                    <div
                      key={item.id}
                      className="border-border flex flex-col justify-between gap-3 rounded-lg border p-3 text-xs sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenDrawer(item.account_id)}
                            className="text-foreground hover:text-primary font-semibold transition-colors"
                          >
                            {item.account_name}
                          </button>
                          <Badge
                            variant={
                              item.status === 'failed'
                                ? 'destructive'
                                : 'secondary'
                            }
                          >
                            {item.status}
                          </Badge>
                          <span className="text-muted-foreground">
                            step #{item.next_step_position}
                          </span>
                        </div>
                        <p className="text-muted-foreground">
                          run_at: {formatDateTime(item.run_at, 'medium')}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void handleAction(
                              'automation_pending',
                              item.id,
                              'retry_now'
                            )
                          }
                        >
                          <RotateCcw className="mr-1 size-3.5" />
                          {t('retryNowBtn')}
                        </Button>
                        {item.status !== 'failed' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void handleAction(
                                'automation_pending',
                                item.id,
                                'mark_failed'
                              )
                            }
                          >
                            {t('markFailedBtn')}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </TabsContent>

              <TabsContent value="webhooks" className="mt-4 space-y-2">
                {queues.webhook_endpoints.length === 0 ? (
                  <p className="text-muted-foreground py-4 text-sm">
                    {t('queueEmpty')}
                  </p>
                ) : (
                  queues.webhook_endpoints.map((wh) => (
                    <div
                      key={wh.id}
                      className="border-border flex flex-col justify-between gap-3 rounded-lg border p-3 text-xs sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Webhook className="text-muted-foreground size-3.5" />
                          <button
                            type="button"
                            onClick={() => onOpenDrawer(wh.account_id)}
                            className="text-foreground hover:text-primary font-semibold transition-colors"
                          >
                            {wh.account_name}
                          </button>
                          <Badge
                            variant={wh.is_active ? 'secondary' : 'destructive'}
                          >
                            {wh.is_active
                              ? t('webhookDegradedBadge', {
                                  count: wh.failure_count,
                                })
                              : t('webhookDisabledBadge', {
                                  count: wh.failure_count,
                                })}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground truncate font-mono">
                          {wh.url}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="shrink-0"
                        disabled={busyKey !== null}
                        onClick={() =>
                          void handleAction(
                            'webhook_endpoint',
                            wh.id,
                            'reenable'
                          )
                        }
                      >
                        {busyKey === `webhook_endpoint:${wh.id}:reenable` ? (
                          <Loader2 className="mr-1 size-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="mr-1 size-3.5" />
                        )}
                        {t('reenableWebhookBtn')}
                      </Button>
                    </div>
                  ))
                )}
              </TabsContent>
            </Tabs>
          )}
        </CardContent>
      </Card>

      {/* Meta Messaging Failure Inspector */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('metaFailuresTitle')}</CardTitle>
          <CardDescription>{t('metaFailuresDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Select
              value={failureAccountId || 'all'}
              onValueChange={(v) =>
                onFailureAccountChange(v === 'all' || !v ? '' : v)
              }
            >
              <SelectTrigger className="w-full sm:w-[240px]">
                <SelectValue placeholder={t('allWorkspaces')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('allWorkspaces')}</SelectItem>
                {tenants.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Input
              value={failureCodeFilter}
              onChange={(e) =>
                onFailureCodeChange(e.target.value.replace(/\D/g, ''))
              }
              placeholder={t('metaCodeFilterPlaceholder')}
              className="w-full sm:w-[190px]"
            />

            <Select
              value={failureDays}
              onValueChange={(v) => onFailureDaysChange(v || '7')}
            >
              <SelectTrigger className="w-[140px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7">{t('lastDays', { days: 7 })}</SelectItem>
                <SelectItem value="14">
                  {t('lastDays', { days: 14 })}
                </SelectItem>
                <SelectItem value="30">
                  {t('lastDays', { days: 30 })}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {failuresLoading && !failures ? (
            <div className="flex justify-center py-8">
              <Loader2 className="text-primary size-5 animate-spin" />
            </div>
          ) : !failures || failures.total_failures === 0 ? (
            <p className="text-muted-foreground py-4 text-sm">
              {t('metaFailuresEmpty')}
            </p>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {failures.by_error_code.map((group) => (
                  <div
                    key={String(group.error_code ?? 'unknown')}
                    className="border-border rounded-lg border p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="destructive" className="font-mono">
                        {group.error_code ?? 'unknown'}
                      </Badge>
                      <span className="text-foreground font-semibold tabular-nums">
                        {t('failureCountAccounts', {
                          count: group.count,
                          accounts: group.affected_accounts,
                        })}
                      </span>
                    </div>
                    {group.error_title && (
                      <p className="text-foreground mt-1.5 font-medium">
                        {group.error_title}
                      </p>
                    )}
                    {group.hint && (
                      <p className="text-muted-foreground mt-1">{group.hint}</p>
                    )}
                  </div>
                ))}
              </div>

              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {failures.failures.slice(0, 30).map((f) => (
                  <div
                    key={f.id}
                    className="border-border flex flex-wrap items-start justify-between gap-2 rounded-md border p-2.5 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenDrawer(f.account_id)}
                          className="hover:text-primary font-semibold transition-colors"
                        >
                          {f.account_name}
                        </button>
                        <Badge variant="outline" className="font-mono">
                          {f.error_code ?? '—'}
                        </Badge>
                        <span className="text-muted-foreground">
                          {f.content_type}
                          {f.template_name ? ` (${f.template_name})` : ''}
                        </span>
                      </div>
                      <p className="text-destructive dark:text-red-400">
                        {f.error_title || 'Delivery error'}
                        {f.error_details ? ` — ${f.error_details}` : ''}
                      </p>
                    </div>
                    <span className="text-muted-foreground shrink-0">
                      {formatDateTime(f.created_at, 'medium')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Manual Cron Runner */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('cronRunnerTitle')}</CardTitle>
          <CardDescription>{t('cronRunnerDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {CRON_JOBS.map((job) => (
              <div
                key={job}
                className="border-border flex flex-col justify-between gap-3 rounded-lg border p-3"
              >
                <div>
                  <p className="font-mono text-xs font-semibold">
                    {CRON_JOB_PATHS[job]}
                  </p>
                  <p className="text-muted-foreground mt-1 text-xs">
                    {t(`cronJobDesc.${job}`)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={runningCron !== null}
                  onClick={() => void handleTriggerCron(job)}
                >
                  {runningCron === job ? (
                    <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                  ) : (
                    <Play className="mr-1.5 size-3.5" />
                  )}
                  {t('runCronBtn')}
                </Button>
              </div>
            ))}
          </div>

          {lastCronResult && (
            <div className="border-border bg-muted/40 space-y-2 rounded-lg border p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  {lastCronResult.ok ? (
                    <CheckCircle2 className="size-4 text-emerald-500" />
                  ) : (
                    <XCircle className="text-destructive size-4" />
                  )}
                  <span className="font-mono">{lastCronResult.job}</span>
                  <Badge
                    variant={lastCronResult.ok ? 'default' : 'destructive'}
                  >
                    HTTP {lastCronResult.status}
                  </Badge>
                </div>
                <span className="text-muted-foreground tabular-nums">
                  {lastCronResult.duration_ms} ms
                </span>
              </div>
              <pre className="bg-background max-h-48 overflow-auto rounded p-2 font-mono text-[11px]">
                {JSON.stringify(lastCronResult.result, null, 2)}
              </pre>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Flow Run Events Inspector Dialog */}
      <Dialog
        open={Boolean(flowDetail)}
        onOpenChange={(open) => {
          if (!open) setFlowDetail(null);
        }}
      >
        <DialogContent className="border-border bg-popover max-w-xl p-6">
          <DialogHeader>
            <DialogTitle>{t('flowEventsModalTitle')}</DialogTitle>
            <DialogDescription>
              {flowDetail?.flow_run.flow_name || flowDetail?.flow_run.flow_id} ·{' '}
              {flowDetail?.flow_run.status}
            </DialogDescription>
          </DialogHeader>
          {flowDetail && (
            <div className="max-h-[60vh] space-y-4 overflow-y-auto text-xs">
              <div>
                <p className="text-foreground mb-1 font-semibold">
                  {t('flowVarsLabel')}
                </p>
                <pre className="bg-muted overflow-auto rounded p-2 font-mono text-[11px]">
                  {JSON.stringify(flowDetail.flow_run.vars, null, 2)}
                </pre>
              </div>
              <div className="space-y-2">
                <p className="text-foreground font-semibold">
                  {t('flowEventsListLabel')} ({flowDetail.events.length})
                </p>
                {flowDetail.events.map((ev) => (
                  <div key={ev.id} className="border-border rounded border p-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline">{ev.event_type}</Badge>
                      <span className="text-muted-foreground">
                        {ev.node_key || '—'} ·{' '}
                        {formatDateTime(ev.created_at, 'medium')}
                      </span>
                    </div>
                    {Object.keys(ev.payload).length > 0 && (
                      <pre className="bg-muted mt-1.5 overflow-auto rounded p-1.5 font-mono text-[11px]">
                        {JSON.stringify(ev.payload, null, 2)}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(confirmForceEndRun)}
        onOpenChange={(open) => {
          if (!open) setConfirmForceEndRun(null);
        }}
      >
        <DialogContent className="border-border bg-popover max-w-md p-6">
          <DialogHeader>
            <DialogTitle>{t('confirmForceEndTitle')}</DialogTitle>
            <DialogDescription>
              {t('confirmForceEndDesc', {
                account: confirmForceEndRun?.accountName ?? '',
                flow: confirmForceEndRun?.flowName ?? '',
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <Button
              variant="outline"
              onClick={() => setConfirmForceEndRun(null)}
            >
              {t('cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (!confirmForceEndRun) return;
                const targetId = confirmForceEndRun.id;
                setConfirmForceEndRun(null);
                void handleAction('flow_run', targetId, 'force_end');
              }}
            >
              {t('forceEndBtn')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
