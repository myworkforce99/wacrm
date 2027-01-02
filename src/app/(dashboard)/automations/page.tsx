'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { PullToRefresh } from '@/components/layout/pull-to-refresh';
import { EmptyIllustration, PageBanner } from '@/components/visuals';
import { Skeleton } from '@/components/dashboard/skeleton';
import { vibrate } from '@/lib/utils/vibrate';
import {
  Zap,
  Plus,
  MoreVertical,
  Copy,
  Pencil,
  Trash2,
  FileText,
  MessageCircle,
  Clock,
  Users,
  PhoneCall,
  Loader2,
  Eye,
  Bell,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

import { createClient } from '@/lib/supabase/client';
import { useCan } from '@/hooks/use-can';
import { useTranslations } from 'next-intl';
import type { Automation } from '@/types';
import { Button } from '@/components/ui/button';
import { GatedButton } from '@/components/ui/gated-button';
import { Switch } from '@/components/ui/switch';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AUTOMATION_TEMPLATES,
  type TemplateSlug,
} from '@/lib/automations/templates';
import {
  triggerMeta,
  formatRelative,
  isKnownTrigger,
} from '@/lib/automations/trigger-meta';
import { cn } from '@/lib/utils';

const TEMPLATE_ORDER: TemplateSlug[] = [
  'welcome_message',
  'out_of_office',
  'lead_qualifier',
  'follow_up_reminder',
  'new_lead_team_alert',
  'ctwa_instant_welcome',
  'brochure_keyword_reply',
  'agent_assigned_notice',
  'hot_lead_escalation',
  'sla_breach_notify',
  'stale_lead_notify',
];

const TEMPLATE_ICON: Record<TemplateSlug, typeof Zap> = {
  welcome_message: MessageCircle,
  out_of_office: Clock,
  lead_qualifier: Users,
  follow_up_reminder: PhoneCall,
  sla_breach_notify: Bell,
  stale_lead_notify: Clock,
  new_lead_team_alert: Bell,
  ctwa_instant_welcome: Zap,
  hot_lead_escalation: Bell,
  agent_assigned_notice: Users,
  brochure_keyword_reply: FileText,
};

export default function AutomationsPage() {
  const router = useRouter();
  const canCreate = useCan('edit-settings');
  const t = useTranslations('Automations.list');
  const [automations, setAutomations] = useState<Automation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aiAutoReplyOn, setAiAutoReplyOn] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Automation | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [recipesOpen, setRecipesOpen] = useState<boolean | null>(null);

  async function load() {
    setError(null);
    try {
      const supabase = createClient();
      const [{ data, error: fetchErr }, aiRes] = await Promise.all([
        supabase
          .from('automations')
          .select('*')
          .order('created_at', { ascending: false }),
        fetch('/api/ai/config').catch(() => null),
      ]);
      if (fetchErr) throw fetchErr;
      setAutomations((data ?? []) as Automation[]);
      if (aiRes?.ok) {
        const ai = await aiRes.json().catch(() => ({}));
        setAiAutoReplyOn(
          Boolean(ai?.configured && ai?.is_active && ai?.auto_reply_enabled)
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load automations'
      );
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function toggleActive(a: Automation, next: boolean) {
    // Optimistic flip so the switch feels instant.
    setAutomations(
      (prev) =>
        prev?.map((x) => (x.id === a.id ? { ...x, is_active: next } : x)) ??
        prev
    );
    try {
      const res = await fetch(`/api/automations/${a.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ is_active: next }),
      });
      if (!res.ok) {
        setAutomations(
          (prev) =>
            prev?.map((x) =>
              x.id === a.id ? { ...x, is_active: !next } : x
            ) ?? prev
        );
        const body = await res.json().catch(() => ({}));
        toast.error(body?.error ?? t('toasts.updateError'));
        return;
      }
      toast.success(next ? t('toasts.activated') : t('toasts.paused'));
    } catch {
      setAutomations(
        (prev) =>
          prev?.map((x) => (x.id === a.id ? { ...x, is_active: !next } : x)) ??
          prev
      );
      toast.error(t('networkError'));
    }
  }

  async function duplicate(a: Automation) {
    try {
      const res = await fetch(`/api/automations/${a.id}/duplicate`, {
        method: 'POST',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        toast.error(body?.error ?? t('toasts.duplicateError'));
        return;
      }
      toast.success(t('toasts.duplicated'));
      load();
    } catch {
      toast.error(t('networkError'));
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/automations/${pendingDelete.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        toast.error(body?.error ?? t('toasts.deleteError'));
        return;
      }
      toast.success(t('toasts.deleted'));
      vibrate([50, 100, 50]);
      setPendingDelete(null);
      load();
    } catch {
      toast.error(t('networkError'));
    } finally {
      setDeleting(false);
    }
  }

  async function startFromTemplate(slug: TemplateSlug) {
    router.push(`/automations/new?template=${slug}`);
  }

  if (error) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2">
        <p className="text-destructive text-sm">{error}</p>
        <Button variant="outline" onClick={() => void load()}>
          {t('retry')}
        </Button>
      </div>
    );
  }

  if (automations === null) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <Skeleton className="h-8 w-40" />
            <Skeleton className="mt-2 h-4 w-60" />
          </div>
          <Skeleton className="hidden h-10 w-28 md:block" />
        </div>
        <div className="grid grid-cols-1 gap-4 pt-6 md:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[120px] rounded-xl" />
          ))}
        </div>
        <div className="space-y-3 pt-6">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  const showTemplates =
    recipesOpen !== null ? recipesOpen : automations.length < 3;

  return (
    <PullToRefresh>
      <div className="space-y-6">
        <PageBanner
          variant="automations-hub"
          description={t('subtitle')}
          action={
            automations.length > 0 ? (
              <GatedButton
                canAct={canCreate}
                gateReason={t('gateCreate')}
                onClick={() => router.push('/automations/new')}
                className="bg-primary text-primary-foreground hover:bg-primary/90 flex items-center gap-1.5"
              >
                <Plus className="h-4 w-4" />
                <span>{t('create')}</span>
              </GatedButton>
            ) : undefined
          }
        />

        <div className="border-border bg-muted/40 text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border px-3.5 py-2.5 text-xs">
          <span className="text-foreground font-semibold">
            {t('guideLabel')}
          </span>
          <span>{t('guideText')}</span>
          <Link
            href="/flows"
            className="text-primary font-medium hover:underline"
          >
            {t('guideFlowsLink')}
          </Link>
          <span>•</span>
          <Link
            href="/agents"
            className="text-primary font-medium hover:underline"
          >
            {t('guideAiLink')}
          </Link>
        </div>

        {aiAutoReplyOn &&
          automations.some(
            (a) =>
              a.is_active &&
              (a.trigger_type === 'new_message_received' ||
                a.trigger_type === 'keyword_match')
          ) && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              <span>{t('aiConflictNotice')} </span>
              <Link href="/agents" className="font-semibold underline">
                {t('guideAiLink')}
              </Link>
            </div>
          )}

        <section>
          <button
            type="button"
            onClick={() => setRecipesOpen(!showTemplates)}
            className="text-muted-foreground hover:text-foreground mb-3 flex items-center gap-1.5 text-sm font-semibold transition-colors"
          >
            <span>{t('templatesTitle')}</span>
            {showTemplates ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
          {showTemplates && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {TEMPLATE_ORDER.map((slug) => {
                const tmpl = AUTOMATION_TEMPLATES[slug];
                const Icon = TEMPLATE_ICON[slug];
                return (
                  <button
                    key={slug}
                    disabled={!canCreate}
                    title={!canCreate ? t('gateCreate') : undefined}
                    onClick={() => startFromTemplate(slug)}
                    className="group border-border bg-card hover:border-primary/50 hover:bg-card/80 flex flex-col items-start rounded-xl border p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <div className="bg-primary/10 text-primary group-hover:bg-primary/15 mb-3 flex h-9 w-9 items-center justify-center rounded-lg">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="text-foreground text-sm font-semibold">
                      {tmpl.name}
                    </div>
                    <p className="text-muted-foreground mt-1 text-xs">
                      {tmpl.description}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {automations.length === 0 ? (
          <div className="border-border bg-card/40 flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center">
            <EmptyIllustration
              variant="automations-empty"
              className="h-24 md:h-28"
            />
            <p className="text-foreground mt-3 text-sm font-medium">
              {t('emptyTitle')}
            </p>
            <p className="text-muted-foreground mt-1 max-w-sm text-xs">
              {t('emptyDesc')}
            </p>
            <GatedButton
              canAct={canCreate}
              gateReason={t('gateCreate')}
              onClick={() => router.push('/automations/new')}
              className="bg-primary text-primary-foreground hover:bg-primary/90 mt-4"
            >
              <Plus className="h-4 w-4" />
              {t('create')}
            </GatedButton>
          </div>
        ) : (
          <ul className="space-y-3">
            {automations.map((a) => (
              <AutomationCard
                key={a.id}
                automation={a}
                canManage={canCreate}
                onToggle={(next) => toggleActive(a, next)}
                onEdit={() => router.push(`/automations/${a.id}/edit`)}
                onDuplicate={() => duplicate(a)}
                onLogs={() => router.push(`/automations/${a.id}/logs`)}
                onDelete={() => setPendingDelete(a)}
                t={t}
              />
            ))}
          </ul>
        )}

        <Dialog
          open={!!pendingDelete}
          onOpenChange={(v) => !v && setPendingDelete(null)}
        >
          <DialogContent className="w-full max-w-[95vw] p-4 sm:max-w-md sm:p-6">
            <DialogHeader>
              <DialogTitle>{t('deleteTitle')}</DialogTitle>
              <DialogDescription>
                {t('deleteDesc', { name: pendingDelete?.name ?? '' })}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="ghost"
                onClick={() => setPendingDelete(null)}
                disabled={deleting}
              >
                {t('cancel')}
              </Button>
              <Button
                variant="destructive"
                onClick={confirmDelete}
                disabled={deleting}
              >
                {deleting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
                {t('delete')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PullToRefresh>
  );
}

function AutomationCard({
  automation,
  canManage,
  onToggle,
  onEdit,
  onDuplicate,
  onLogs,
  onDelete,
  t,
}: {
  automation: Automation;
  canManage: boolean;
  onToggle: (next: boolean) => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onLogs: () => void;
  onDelete: () => void;
  t: ReturnType<typeof useTranslations>;
}) {
  const tTriggers = useTranslations('Automations.builder.triggers');
  const tRelative = useTranslations('Automations.relative');
  const meta = triggerMeta(automation.trigger_type);
  const triggerLabel = isKnownTrigger(automation.trigger_type)
    ? tTriggers(`${automation.trigger_type}.label`)
    : automation.trigger_type;
  return (
    <li className="border-border bg-card hover:border-border rounded-xl border transition-colors">
      <div className="flex items-center gap-4 p-4">
        <div
          className="bg-primary/10 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg"
          aria-hidden
        >
          <Zap className="text-primary h-5 w-5" />
        </div>

        <button
          type="button"
          onClick={onEdit}
          className="min-w-0 flex-1 cursor-pointer text-left"
        >
          <div className="flex items-center gap-2">
            <span className="text-foreground truncate text-sm font-semibold">
              {automation.name}
            </span>
            {automation.is_active && (
              <span
                className="relative flex h-2 w-2"
                aria-label={t('activeIndicator')}
              >
                <span className="bg-primary absolute inline-flex h-full w-full animate-ping rounded-full opacity-75" />
                <span className="bg-primary relative inline-flex h-2 w-2 rounded-full" />
              </span>
            )}
          </div>
          {automation.description && (
            <p className="text-muted-foreground mt-0.5 truncate text-xs">
              {automation.description}
            </p>
          )}
          <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span
              className={cn(
                'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
                meta.pillClass
              )}
            >
              {triggerLabel}
            </span>
            <span className="tabular-nums">
              {automation.execution_count === 1
                ? t('runs', { count: automation.execution_count })
                : t('runsPlural', { count: automation.execution_count })}
            </span>
            <span aria-hidden>·</span>
            <span>
              {t('lastRun', {
                time: formatRelative(automation.last_executed_at, tRelative),
              })}
            </span>
          </div>
        </button>

        <div className="flex items-center gap-3">
          <Switch
            checked={automation.is_active}
            disabled={!canManage}
            onCheckedChange={(v) => onToggle(!!v)}
            aria-label={automation.is_active ? t('deactivate') : t('activate')}
          />

          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t('openMenu')}
              className="text-muted-foreground hover:bg-muted hover:text-foreground data-[popup-open]:bg-muted inline-flex size-11 items-center justify-center rounded-md transition-colors lg:size-8"
            >
              <MoreVertical className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={onEdit}>
                {canManage ? (
                  <Pencil className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
                {canManage ? t('edit') : t('view')}
              </DropdownMenuItem>
              {canManage && (
                <DropdownMenuItem onClick={onDuplicate}>
                  <Copy className="h-4 w-4" />
                  {t('duplicate')}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={onLogs}>
                <FileText className="h-4 w-4" />
                {t('viewLogs')}
              </DropdownMenuItem>
              {canManage && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={onDelete}>
                    <Trash2 className="h-4 w-4" />
                    {t('delete')}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </li>
  );
}
