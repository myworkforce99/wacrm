'use client';

/**
 * PipelinesPage
 *
 * Sales Pipelines & Deals view for Real Estate vertical CRM.
 * Comprehensive overhaul adhering to the 6-pillar standard:
 *  1. Situational Awareness KPI Strip: Live pipeline value in ₹ INR,
 *     active open deals, weighted win forecast, monthly closures, and win rate %.
 *  2. Real Estate Filtering & Omni-Search: Search by deal, buyer, phone, location;
 *     multi-dimensional filters by Source, Agent, Deal Value range, and Status.
 *  3. Desktop High-Density View: Smooth toggle between visual Kanban board
 *     (@dnd-kit drag & drop) and high-density Real Estate Deal Table.
 *  4. Native Mobile Experience: PullToRefresh, clean stage tabs, and 1-tap
 *     action buttons (WhatsApp, Call, Schedule Visit, Move Stage).
 *  5. Real Estate Vertical Qualification: Live budget preview, brokerage
 *     calculation, and 1-click Schedule Site Visit integration.
 *  6. Cross-Module Wiring: Deep links to WhatsApp inbox, click-to-call, and
 *     direct ScheduleVisitSheet modal triggers.
 */

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { Pipeline, PipelineStage, Deal, Profile, Contact } from '@/types';
import { PipelineBoard } from '@/components/pipelines/pipeline-board';
import { PipelineSettings } from '@/components/pipelines/pipeline-settings';
import { DealForm } from '@/components/pipelines/deal-form';
import { PipelineAnalytics } from '@/components/pipelines/pipeline-analytics';
import { DealTable } from '@/components/pipelines/deal-table';
import { ScheduleVisitSheet } from '@/components/site-visits/schedule-visit-sheet';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyIllustration } from '@/components/visuals';
import { PullToRefresh } from '@/components/layout/pull-to-refresh';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  GitBranch,
  Plus,
  ChevronDown,
  Settings,
  Download,
  Trophy,
  XCircle,
  Kanban,
  TableProperties,
  Search,
  X,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCan } from '@/hooks/use-can';
import { useAuth } from '@/hooks/use-auth';
import { canManageMembers } from '@/lib/auth/roles';
import { GatedButton } from '@/components/ui/gated-button';
import { useTranslations } from 'next-intl';

import {
  CANONICAL_RE_PIPELINE_STAGES,
  PIPELINE_TEMPLATES,
} from '@/lib/constants/real-estate';

// Default stage seeding specification (aligned with handle_new_user / seed_re_presets_for_account)
const SPEC_DEFAULT_STAGES = CANONICAL_RE_PIPELINE_STAGES;

import { KNOWN_LEAD_SOURCES } from '@/lib/contacts/sources';
import { LostReasonModal } from '@/components/pipelines/lost-reason-modal';

type StatusFilter = 'open' | 'won' | 'lost' | 'all';
type ViewMode = 'kanban' | 'table';

type ContactWithLeadDetails = Contact & {
  lead_details?: { location_preference?: string; source?: string } | null;
};

const KNOWN_SOURCES = KNOWN_LEAD_SOURCES as readonly string[];

export default function PipelinesPage() {
  const t = useTranslations('Pipelines.page');
  const tBoard = useTranslations('Pipelines.board');
  const supabase = createClient();
  const canEditSettings = useCan('edit-settings');
  const canCreateDeals = useCan('send-messages');
  const isViewOnly = useCan('view-only');
  const { accountId, accountRole, profile, defaultCurrency } = useAuth();
  const isManager = accountRole ? canManageMembers(accountRole) : false;
  const isAgentScoped = accountRole === 'agent';

  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [selectedPipelineId, setSelectedPipelineId] = useState<string>('');
  const [stages, setStages] = useState<PipelineStage[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [brokeragePct, setBrokeragePct] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  // View mode: Kanban vs High-Density Table
  const [viewMode, setViewMode] = useState<ViewMode>('kanban');

  // Search & Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open');
  const [selectedSource, setSelectedSource] = useState('all');
  const [selectedAssignee, setSelectedAssignee] = useState('all');
  const [selectedValueRange, setSelectedValueRange] = useState('all');

  // Dialog / Sheet states
  const [newPipelineOpen, setNewPipelineOpen] = useState(false);
  const [newPipelineName, setNewPipelineName] = useState('');
  const [newPipelineTemplateId, setNewPipelineTemplateId] =
    useState<string>('residential_sales');
  const [creating, setCreating] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Deal form sheet
  const [dealFormOpen, setDealFormOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null);
  const [defaultStageId, setDefaultStageId] = useState<string>('');

  // Cross-module ScheduleVisitSheet
  const [scheduleVisitOpen, setScheduleVisitOpen] = useState(false);
  const [scheduleVisitContactId, setScheduleVisitContactId] = useState<
    string | undefined
  >(undefined);

  // Move deal bottom sheet
  const [moveDealId, setMoveDealId] = useState<string | null>(null);
  const [lostInterceptDealId, setLostInterceptDealId] = useState<string | null>(
    null
  );
  const [lostInterceptLoading, setLostInterceptLoading] = useState(false);

  // Guard against double-seeding
  const seedAttempted = useRef(false);

  const loadPipelines = useCallback(async () => {
    const { data, error } = await supabase
      .from('pipelines')
      .select('*')
      .order('created_at');
    if (error) {
      console.error('Failed to load pipelines:', error.message);
      return [];
    }
    return (data ?? []) as Pipeline[];
  }, [supabase]);

  const loadStages = useCallback(
    async (pipelineId: string) => {
      const { data } = await supabase
        .from('pipeline_stages')
        .select('*')
        .eq('pipeline_id', pipelineId)
        .order('position');
      return (data ?? []) as PipelineStage[];
    },
    [supabase]
  );

  const loadDeals = useCallback(
    async (pipelineId: string) => {
      const { data } = await supabase
        .from('deals')
        .select(
          '*, contact:contacts(*, lead_details(*)), assignee:profiles!deals_assigned_to_fkey(*), lost_reason:lost_reasons(*)'
        )
        .eq('pipeline_id', pipelineId)
        .order('created_at', { ascending: false })
        .limit(1000);
      return (data ?? []) as Deal[];
    },
    [supabase]
  );

  const loadProfiles = useCallback(async () => {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .order('full_name');
    return (data ?? []) as Profile[];
  }, [supabase]);

  const loadBrokerageSettings = useCallback(async () => {
    if (!accountId) return;
    const { data } = await supabase
      .from('accounts')
      .select('settings')
      .eq('id', accountId)
      .single();
    const pct =
      ((data?.settings as Record<string, unknown> | null)?.brokerage_pct as
        number | null) ?? 2;
    setBrokeragePct(pct);
  }, [accountId, supabase]);

  const seedDefaultPipeline =
    useCallback(async (): Promise<Pipeline | null> => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user || !accountId) return null;

      const { data: pipeline, error } = await supabase
        .from('pipelines')
        .insert({
          user_id: user.id,
          account_id: accountId,
          name: 'Sales Pipeline',
        })
        .select()
        .single();

      if (error || !pipeline) {
        console.error('Failed to seed pipeline:', error?.message);
        return null;
      }

      const stagesPayload = SPEC_DEFAULT_STAGES.map((s) => ({
        pipeline_id: pipeline.id,
        name: s.name,
        color: s.color,
        position: s.position,
      }));
      const { error: stagesError } = await supabase
        .from('pipeline_stages')
        .insert(stagesPayload);
      if (stagesError) {
        console.error('Failed to seed pipeline stages:', stagesError.message);
      }

      return pipeline as Pipeline;
    }, [supabase, accountId]);

  // Initial load + seed-if-empty (deferred to satisfy React 19 effect rules)
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        setLoading(true);
        const [list, profs] = await Promise.all([
          loadPipelines(),
          loadProfiles(),
        ]);
        await loadBrokerageSettings();

        let finalPipelines = list;
        const canSeed = accountRole === 'owner' || accountRole === 'admin';
        if (list.length === 0 && canSeed && !seedAttempted.current) {
          seedAttempted.current = true;
          const seeded = await seedDefaultPipeline();
          if (seeded) finalPipelines = await loadPipelines();
        }

        if (cancelled) return;
        setPipelines(finalPipelines);
        setProfiles(profs);
        if (finalPipelines.length > 0) {
          setSelectedPipelineId((prev) =>
            prev && finalPipelines.some((p) => p.id === prev)
              ? prev
              : finalPipelines[0].id
          );
        } else {
          setSelectedPipelineId('');
        }
        setLoading(false);
      })();
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    loadPipelines,
    loadProfiles,
    loadBrokerageSettings,
    seedDefaultPipeline,
    accountRole,
  ]);

  // Load stages + deals whenever selected pipeline changes
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!selectedPipelineId) {
        setStages([]);
        setDeals([]);
        return;
      }
      void (async () => {
        const [s, d] = await Promise.all([
          loadStages(selectedPipelineId),
          loadDeals(selectedPipelineId),
        ]);
        if (cancelled) return;
        setStages(s);
        setDeals(d);
      })();
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectedPipelineId, loadStages, loadDeals]);

  const refreshPipelines = useCallback(async () => {
    const list = await loadPipelines();
    setPipelines(list);
    if (list.length === 0) setSelectedPipelineId('');
    else if (!list.some((p) => p.id === selectedPipelineId))
      setSelectedPipelineId(list[0].id);
  }, [loadPipelines, selectedPipelineId]);

  const refreshStages = useCallback(async () => {
    if (!selectedPipelineId) return;
    setStages(await loadStages(selectedPipelineId));
  }, [loadStages, selectedPipelineId]);

  const refreshDeals = useCallback(async () => {
    if (!selectedPipelineId) return;
    setDeals(await loadDeals(selectedPipelineId));
  }, [loadDeals, selectedPipelineId]);

  const handleDealMoved = useCallback(
    async (dealId: string, newStageId: string) => {
      if (!canCreateDeals) return;
      const targetStage = stages.find((s) => s.id === newStageId);
      if (targetStage?.name.toLowerCase().includes('lost')) {
        setLostInterceptDealId(dealId);
        return;
      }
      // Optimistic update
      setDeals((prev) =>
        prev.map((d) => (d.id === dealId ? { ...d, stage_id: newStageId } : d))
      );
      const res = await fetch(`/api/deals/${dealId}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage_id: newStageId }),
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (body.error === 'DEAL_NOT_YOURS') {
          setDeals((prev) => {
            const deal = prev.find((d) => d.id === dealId);
            const ownerName =
              deal?.assignee?.full_name ||
              deal?.assignee?.email ||
              'another agent';
            toast.error(
              `This lead belongs to ${ownerName}. Contact your admin to move it.`
            );
            return prev;
          });
        } else {
          toast.error(t('toastFailedMoveDeal'));
        }
        refreshDeals();
      }
    },
    [canCreateDeals, refreshDeals, stages, t]
  );

  async function handleLostConfirmed({
    lost_reason_id,
    lost_note,
    re_engage_on,
  }: {
    lost_reason_id: string;
    lost_note?: string;
    re_engage_on?: string;
  }) {
    if (!lostInterceptDealId) return;
    setLostInterceptLoading(true);
    try {
      const res = await fetch(`/api/deals/${lostInterceptDealId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'lost',
          lost_reason_id,
          lost_note: lost_note || null,
          re_engage_on: re_engage_on || null,
        }),
        headers: { 'Content-Type': 'application/json' },
      });
      if (res.ok) {
        toast.success(tBoard('markedLost'));
        await refreshDeals();
      } else {
        const body = await res.json().catch(() => ({}));
        toast.error(
          body?.error === 'DEAL_NOT_YOURS'
            ? tBoard('dealNotYours')
            : (body?.error ?? t('toastFailedMoveDeal'))
        );
      }
    } catch {
      toast.error(t('toastFailedMoveDeal'));
    } finally {
      setLostInterceptLoading(false);
      setLostInterceptDealId(null);
    }
  }

  const handleAddDeal = useCallback(
    (stageId?: string) => {
      if (!canCreateDeals) return;
      setEditingDeal(null);
      setDefaultStageId(stageId ?? stages[0]?.id ?? '');
      setDealFormOpen(true);
    },
    [canCreateDeals, stages]
  );

  const handleEditDeal = useCallback((deal: Deal) => {
    setEditingDeal(deal);
    setDefaultStageId(deal.stage_id);
    setDealFormOpen(true);
  }, []);

  const handleScheduleVisitFromDeal = useCallback((deal: Deal) => {
    if (deal.contact_id) {
      setScheduleVisitContactId(deal.contact_id);
      setScheduleVisitOpen(true);
    } else {
      toast.error('This deal does not have a linked contact');
    }
  }, []);

  const handleScheduleVisitFromContactId = useCallback((contactId: string) => {
    setScheduleVisitContactId(contactId);
    setScheduleVisitOpen(true);
  }, []);

  async function handleCreatePipeline() {
    const name = newPipelineName.trim();
    if (!name) return;
    setCreating(true);

    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user || !accountId) {
      toast.error(t('toastNotLinkedToAccount'));
      setCreating(false);
      return;
    }

    const { data: pipeline, error } = await supabase
      .from('pipelines')
      .insert({ user_id: user.id, account_id: accountId, name })
      .select()
      .single();

    if (error || !pipeline) {
      toast.error(t('toastFailedCreatePipeline'));
      setCreating(false);
      return;
    }

    const selectedTemplate = PIPELINE_TEMPLATES.find(
      (tpl) => tpl.id === newPipelineTemplateId
    );
    const stagesSource = selectedTemplate?.stages ?? SPEC_DEFAULT_STAGES;
    const stagesPayload = stagesSource.map((s) => ({
      pipeline_id: pipeline.id,
      name: s.name,
      color: s.color,
      position: s.position,
    }));
    const { error: stagesError } = await supabase
      .from('pipeline_stages')
      .insert(stagesPayload);
    if (stagesError) {
      toast.error(t('stagesCreateFailed'));
    }

    setNewPipelineName('');
    setNewPipelineTemplateId('residential_sales');
    setNewPipelineOpen(false);
    setSelectedPipelineId(pipeline.id);
    await refreshPipelines();
    setCreating(false);
    toast.success(t('toastPipelineCreated'));
  }

  const selectedPipeline = pipelines.find((p) => p.id === selectedPipelineId);

  // Role-based scoping for individual sales agents:
  // Non-manager agents only view their own assigned deals, while Viewers
  // keep full read-only workspace visibility across all deals.
  const scopedDeals = useMemo(() => {
    if (isAgentScoped && profile?.id) {
      return deals.filter((d) => d.assigned_to === profile.id);
    }
    return deals;
  }, [deals, isAgentScoped, profile]);

  // Status counts for tabs
  const openDeals = useMemo(
    () => scopedDeals.filter((d) => d.status === 'open' || !d.status),
    [scopedDeals]
  );
  const wonDeals = useMemo(
    () => scopedDeals.filter((d) => d.status === 'won'),
    [scopedDeals]
  );
  const lostDeals = useMemo(
    () => scopedDeals.filter((d) => d.status === 'lost'),
    [scopedDeals]
  );

  const filterCounts: Record<StatusFilter, number> = {
    open: openDeals.length,
    won: wonDeals.length,
    lost: lostDeals.length,
    all: scopedDeals.length,
  };

  // Multi-dimensional filtering across omni-search, status, source, assignee, value range
  const filteredDeals = useMemo(() => {
    return scopedDeals.filter((deal) => {
      // 1. Status Filter
      if (statusFilter === 'open' && deal.status !== 'open' && deal.status)
        return false;
      if (statusFilter === 'won' && deal.status !== 'won') return false;
      if (statusFilter === 'lost' && deal.status !== 'lost') return false;

      // 2. Omni-search query
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const titleMatch = deal.title?.toLowerCase().includes(q);
        const contactNameMatch = deal.contact?.name?.toLowerCase().includes(q);
        const contactPhoneMatch = deal.contact?.phone
          ?.toLowerCase()
          .includes(q);
        const contact = deal.contact as ContactWithLeadDetails | undefined;
        const locationMatch = contact?.lead_details?.location_preference
          ?.toLowerCase()
          .includes(q);
        const notesMatch = deal.notes?.toLowerCase().includes(q);
        if (
          !titleMatch &&
          !contactNameMatch &&
          !contactPhoneMatch &&
          !locationMatch &&
          !notesMatch
        ) {
          return false;
        }
      }

      // 3. Source Filter
      if (selectedSource !== 'all') {
        const contact = deal.contact as ContactWithLeadDetails | undefined;
        const src = contact?.lead_details?.source || 'Manual Entry';
        if (src.toLowerCase() !== selectedSource.toLowerCase()) return false;
      }

      // 4. Assignee Filter (for managers and read-only auditors)
      if (!isAgentScoped && selectedAssignee !== 'all') {
        if (selectedAssignee === 'unassigned') {
          if (deal.assigned_to) return false;
        } else {
          if (deal.assigned_to !== selectedAssignee) return false;
        }
      }

      // 5. Value Range Filter
      if (selectedValueRange !== 'all') {
        const v = Number(deal.value || 0);
        if (selectedValueRange === 'under_50l' && v >= 5000000) return false;
        if (
          selectedValueRange === '50l_to_1cr' &&
          (v < 5000000 || v >= 10000000)
        )
          return false;
        if (
          selectedValueRange === '1cr_to_25cr' &&
          (v < 10000000 || v > 25000000)
        )
          return false;
        if (selectedValueRange === 'above_25cr' && v <= 25000000) return false;
      }

      return true;
    });
  }, [
    scopedDeals,
    isAgentScoped,
    statusFilter,
    search,
    selectedSource,
    selectedAssignee,
    selectedValueRange,
  ]);

  const hasActiveFilters =
    search.trim() !== '' ||
    selectedSource !== 'all' ||
    (!isAgentScoped && selectedAssignee !== 'all') ||
    selectedValueRange !== 'all';

  const activeFiltersCount =
    (search.trim() ? 1 : 0) +
    (selectedSource !== 'all' ? 1 : 0) +
    (!isAgentScoped && selectedAssignee !== 'all' ? 1 : 0) +
    (selectedValueRange !== 'all' ? 1 : 0);

  function clearAllFilters() {
    setSearch('');
    setSelectedSource('all');
    setSelectedAssignee('all');
    setSelectedValueRange('all');
  }

  const moveDeal = moveDealId ? deals.find((d) => d.id === moveDealId) : null;

  if (loading) {
    return (
      <div className="space-y-6 pb-20">
        <div className="flex items-center justify-between">
          <div className="bg-muted h-8 w-48 animate-pulse rounded" />
          <div className="bg-muted h-9 w-28 animate-pulse rounded-lg" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="bg-muted/50 h-20 animate-pulse rounded-xl"
            />
          ))}
        </div>
        <div className="flex gap-3 overflow-hidden">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="bg-muted/50 h-96 w-72 shrink-0 animate-pulse rounded-xl"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <PullToRefresh
      onRefresh={async () => {
        await Promise.all([
          refreshPipelines(),
          refreshStages(),
          refreshDeals(),
        ]);
      }}
    >
      <div className="space-y-5 pb-20">
        {/* Page Header */}
        <PageHeader
          title={
            <div className="flex items-center gap-3">
              <DropdownMenu>
                <DropdownMenuTrigger className="border-border bg-card text-foreground hover:bg-muted data-[popup-open]:bg-muted inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-base font-bold shadow-xs transition-colors">
                  <GitBranch className="text-primary size-4" />
                  <span>{selectedPipeline?.name ?? t('selectPipeline')}</span>
                  <ChevronDown className="text-muted-foreground size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  className="border-border bg-popover text-popover-foreground w-64"
                >
                  {pipelines.length === 0 && (
                    <DropdownMenuItem
                      disabled
                      className="text-muted-foreground"
                    >
                      {t('noPipelinesYet')}
                    </DropdownMenuItem>
                  )}
                  {pipelines.map((p) => (
                    <DropdownMenuItem
                      key={p.id}
                      onClick={() => setSelectedPipelineId(p.id)}
                      className={
                        p.id === selectedPipelineId
                          ? 'text-primary font-semibold'
                          : 'text-popover-foreground'
                      }
                    >
                      <GitBranch className="mr-2 size-3.5" />
                      {p.name}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator className="bg-border" />
                  {selectedPipeline && canEditSettings && (
                    <DropdownMenuItem
                      onClick={() => setSettingsOpen(true)}
                      className="text-popover-foreground"
                    >
                      <Settings className="mr-2 size-3.5" />
                      {t('managePipelines')}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          }
          subtitle={t('subtitle')}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <GatedButton
                variant="outline"
                size="sm"
                canAct={canEditSettings}
                gateReason={t('gateExportDeals')}
                onClick={() => {
                  window.open('/api/deals/export', '_self');
                }}
                className="border-border bg-card text-foreground hover:bg-muted min-h-11 text-xs shadow-xs md:h-8 md:min-h-0"
              >
                <Download className="mr-1 size-3.5" />
                {t('exportDeals')}
              </GatedButton>

              <GatedButton
                variant="outline"
                size="sm"
                canAct={canEditSettings}
                gateReason={t('gateCreatePipelines')}
                onClick={() => setNewPipelineOpen(true)}
                className="border-border bg-card text-foreground hover:bg-muted min-h-11 text-xs shadow-xs md:h-8 md:min-h-0"
              >
                <Plus className="mr-1 size-3.5" />
                {t('addPipeline')}
              </GatedButton>

              <GatedButton
                size="sm"
                canAct={canCreateDeals}
                gateReason={t('gateCreateDeals')}
                disabled={!selectedPipelineId || stages.length === 0}
                onClick={() => handleAddDeal()}
                className="bg-primary text-primary-foreground hover:bg-primary/90 min-h-11 text-xs shadow-xs md:h-8 md:min-h-0"
              >
                <Plus className="mr-1 size-3.5" />
                {t('addDeal')}
              </GatedButton>
            </div>
          }
        />

        {/* Situational Awareness KPI Strip */}
        {pipelines.length > 0 && (
          <PipelineAnalytics
            stages={stages}
            deals={scopedDeals}
            activeFilter={statusFilter}
            onFilterChange={setStatusFilter}
          />
        )}

        {/* Real Estate Filtering & Omni-Search Toolbar */}
        {pipelines.length > 0 && (
          <div className="border-border/70 bg-card space-y-3 rounded-xl border p-3 shadow-xs">
            <div className="flex flex-col gap-2.5 md:flex-row">
              {/* Omni-Search Box */}
              <div className="relative w-full md:w-80">
                <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('searchPlaceholder')}
                  className="bg-muted/40 border-border placeholder:text-muted-foreground focus:ring-primary/30 w-full rounded-lg border py-1.5 pr-8 pl-9 text-xs"
                />
                {search && (
                  <button
                    onClick={() => setSearch('')}
                    className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2.5 -translate-y-1/2"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>

              {/* Multi-Dimensional Filter Dropdowns */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Source Filter */}
                <Select
                  value={selectedSource}
                  onValueChange={(val) => setSelectedSource(val || 'all')}
                >
                  <SelectTrigger
                    label={t('filterSource')}
                    className="bg-muted/40 border-border text-foreground h-9 min-w-[140px] text-xs"
                  >
                    <SelectValue placeholder={t('filterAllSources')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectLabel>{t('filterSource')}</SelectLabel>
                    <SelectSeparator />
                    <SelectItem value="all">{t('filterAllSources')}</SelectItem>
                    {KNOWN_SOURCES.map((src) => (
                      <SelectItem key={src} value={src}>
                        {src}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* Assignee / Agent Filter (for managers & read-only viewers) */}
                {(isManager || isViewOnly) && profiles.length > 0 && (
                  <Select
                    value={selectedAssignee}
                    onValueChange={(val) => setSelectedAssignee(val || 'all')}
                  >
                    <SelectTrigger
                      label={t('filterAssignee')}
                      className="bg-muted/40 border-border text-foreground h-9 min-w-[140px] text-xs"
                    >
                      <SelectValue placeholder={t('filterAllAssignees')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectLabel>{t('filterAssignee')}</SelectLabel>
                      <SelectSeparator />
                      <SelectItem value="all">
                        {t('filterAllAssignees')}
                      </SelectItem>
                      <SelectItem value="unassigned">
                        {t('filterUnassigned')}
                      </SelectItem>
                      {profiles.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.full_name || p.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                {/* Agent Scoped Indicator (for individual sales agents) */}
                {isAgentScoped && (
                  <div
                    className="bg-primary/10 border-primary/20 text-primary flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-medium shadow-2xs"
                    title={t('filterMyDeals')}
                  >
                    <UserCheck className="size-3.5" />
                    <span>{t('filterMyDeals')}</span>
                  </div>
                )}

                {/* Deal Value Range Filter */}
                <Select
                  value={selectedValueRange}
                  onValueChange={(val) => setSelectedValueRange(val || 'all')}
                >
                  <SelectTrigger
                    label={t('filterValueRange')}
                    className="bg-muted/40 border-border text-foreground h-9 min-w-[150px] text-xs"
                  >
                    <SelectValue placeholder={t('filterAllValues')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectLabel>{t('filterValueRange')}</SelectLabel>
                    <SelectSeparator />
                    <SelectItem value="all">{t('filterAllValues')}</SelectItem>
                    <SelectItem value="under_50l">
                      {t('filterUnder50L')}
                    </SelectItem>
                    <SelectItem value="50l_to_1cr">
                      {t('filter50LTo1Cr')}
                    </SelectItem>
                    <SelectItem value="1cr_to_25cr">
                      {t('filter1CrTo25Cr')}
                    </SelectItem>
                    <SelectItem value="above_25cr">
                      {t('filterAbove25Cr')}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Status Tabs & Desktop View Mode Switcher */}
            <div className="border-border/40 flex flex-wrap items-center justify-between gap-3 border-t pt-2.5">
              {/* Status Filter Tabs */}
              <div className="border-border bg-muted/40 flex max-w-full gap-1 overflow-x-auto rounded-lg border p-0.5">
                {(
                  [
                    {
                      key: 'open' as StatusFilter,
                      label: t('filterOpen'),
                      icon: <Kanban className="size-3.5" />,
                    },
                    {
                      key: 'won' as StatusFilter,
                      label: t('filterWon'),
                      icon: <Trophy className="size-3.5" />,
                    },
                    {
                      key: 'lost' as StatusFilter,
                      label: t('filterLost'),
                      icon: <XCircle className="size-3.5" />,
                    },
                    {
                      key: 'all' as StatusFilter,
                      label: t('filterAll'),
                      icon: null,
                    },
                  ] as {
                    key: StatusFilter;
                    label: string;
                    icon: React.ReactNode;
                  }[]
                ).map(({ key, label, icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStatusFilter(key)}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                      statusFilter === key
                        ? 'bg-card text-foreground font-semibold shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {icon}
                    {label}
                    <span
                      className={`py-0.2 rounded-full px-1.5 text-[10px] font-semibold ${
                        statusFilter === key
                          ? 'bg-primary/10 text-primary'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {filterCounts[key]}
                    </span>
                  </button>
                ))}
              </div>

              {/* Active Filter Pill & View Switcher */}
              <div className="flex items-center gap-2">
                {hasActiveFilters && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={clearAllFilters}
                    className="h-8 gap-1 border border-red-200/60 bg-red-50 px-2.5 text-xs font-medium text-red-600 shadow-2xs transition-colors hover:border-red-300 hover:bg-red-100 hover:text-red-700 dark:border-red-900/40 dark:bg-red-950/40 dark:text-red-400 dark:hover:border-red-800 dark:hover:bg-red-900/50 dark:hover:text-red-300"
                  >
                    <X className="size-3.5" />
                    {t('clearFilters')} ({activeFiltersCount})
                  </Button>
                )}

                {/* View Switcher: Kanban vs Table (unified design across mobile and desktop) */}
                {statusFilter === 'open' && (
                  <div className="border-border bg-muted/40 flex items-center rounded-lg border p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode('kanban')}
                      title={t('viewKanban')}
                      className={`flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-all select-none ${
                        viewMode === 'kanban'
                          ? 'bg-card text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Kanban className="size-3.5" />
                      <span>{t('viewKanban')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('table')}
                      title={t('viewTable')}
                      className={`flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-all select-none ${
                        viewMode === 'table'
                          ? 'bg-card text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <TableProperties className="size-3.5" />
                      <span>{t('viewTable')}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Board or Table based on selected filter and view mode */}
        {pipelines.length === 0 ? (
          <div className="border-border flex flex-col items-center justify-center rounded-xl border border-dashed py-14">
            <EmptyIllustration
              variant="pipelines-empty"
              className="h-24 md:h-28"
            />
            <h3 className="text-foreground mt-3 text-lg font-medium">
              {t('noPipelinesYet')}
            </h3>
            <p className="text-muted-foreground mt-2 max-w-sm text-center text-sm">
              {canEditSettings
                ? t('createToStartTracking')
                : t('askAdminPipeline')}
            </p>
            <GatedButton
              canAct={canEditSettings}
              gateReason={t('gateCreatePipelines')}
              onClick={() => setNewPipelineOpen(true)}
              className="bg-primary text-primary-foreground hover:bg-primary/90 mt-4"
            >
              <Plus className="mr-1 size-4" />
              {t('createPipeline')}
            </GatedButton>
          </div>
        ) : statusFilter === 'open' && viewMode === 'kanban' ? (
          <PipelineBoard
            stages={stages}
            deals={filteredDeals}
            onDealMoved={handleDealMoved}
            onAddDeal={handleAddDeal}
            onEditDeal={handleEditDeal}
            onScheduleVisit={
              canCreateDeals ? handleScheduleVisitFromDeal : undefined
            }
            readOnly={!canCreateDeals}
          />
        ) : (
          <DealTable
            deals={filteredDeals}
            stages={stages}
            brokeragePct={brokeragePct}
            defaultCurrency={defaultCurrency}
            onEditDeal={handleEditDeal}
            onMoveDeal={(d) => setMoveDealId(d.id)}
            onScheduleVisit={handleScheduleVisitFromDeal}
            readOnly={!canCreateDeals}
          />
        )}

        {/* New Pipeline Dialog */}
        <Dialog open={newPipelineOpen} onOpenChange={setNewPipelineOpen}>
          <DialogContent className="bg-popover border-border w-full max-w-[95vw] p-4 sm:max-w-sm sm:p-6">
            <DialogHeader>
              <DialogTitle className="text-popover-foreground">
                {t('newPipeline')}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div>
                <Label className="text-muted-foreground">
                  {t('pipelineName')}
                </Label>
                <Input
                  value={newPipelineName}
                  onChange={(e) => setNewPipelineName(e.target.value)}
                  placeholder={t('pipelineNamePlaceholder')}
                  className="bg-muted border-border text-foreground mt-2"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreatePipeline();
                  }}
                />
              </div>
              <div>
                <Label className="text-muted-foreground">Stage Template</Label>
                <Select
                  value={newPipelineTemplateId}
                  onValueChange={(v) => {
                    if (v) setNewPipelineTemplateId(v);
                  }}
                >
                  <SelectTrigger className="bg-muted border-border text-foreground mt-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border-border">
                    {PIPELINE_TEMPLATES.map((tpl) => (
                      <SelectItem key={tpl.id} value={tpl.id}>
                        {tpl.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-muted-foreground mt-1.5 text-[11px]">
                  {(
                    PIPELINE_TEMPLATES.find(
                      (tpl) => tpl.id === newPipelineTemplateId
                    ) ?? PIPELINE_TEMPLATES[0]
                  ).stages
                    .map((s) => s.name)
                    .join(' → ')}
                </p>
              </div>
            </div>
            <DialogFooter className="bg-popover/50 border-border">
              <Button
                variant="outline"
                onClick={() => setNewPipelineOpen(false)}
                className="border-border text-muted-foreground hover:bg-muted"
              >
                {t('cancel')}
              </Button>
              <Button
                onClick={handleCreatePipeline}
                disabled={creating || !newPipelineName.trim()}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {creating ? t('creating') : t('createPipelineBtn')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Pipeline Settings */}
        {selectedPipeline && (
          <PipelineSettings
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            pipeline={selectedPipeline}
            stages={stages}
            onPipelinesChanged={refreshPipelines}
            onStagesChanged={refreshStages}
            onCreateNewPipeline={() => {
              setSettingsOpen(false);
              setNewPipelineOpen(true);
            }}
          />
        )}

        {/* Deal Form (Sheet) */}
        <DealForm
          open={dealFormOpen}
          onOpenChange={setDealFormOpen}
          deal={editingDeal}
          pipelineId={selectedPipelineId}
          stages={stages}
          defaultStageId={defaultStageId}
          onSaved={refreshDeals}
          onScheduleVisit={
            canCreateDeals ? handleScheduleVisitFromContactId : undefined
          }
          readOnly={!canCreateDeals}
        />

        {/* Cross-Module Schedule Visit Sheet */}
        <ScheduleVisitSheet
          open={scheduleVisitOpen}
          onOpenChange={setScheduleVisitOpen}
          defaultContactId={scheduleVisitContactId}
          onSuccess={() => {
            setScheduleVisitOpen(false);
            refreshDeals();
          }}
        />

        {/* Move Deal Stage Bottom Sheet */}
        <Sheet
          open={!!moveDealId}
          onOpenChange={(open) => !open && setMoveDealId(null)}
        >
          <SheetContent
            side="bottom"
            className="bg-popover border-border rounded-t-xl border-t sm:mx-auto sm:max-w-md"
          >
            <SheetHeader className="mb-4">
              <SheetTitle className="text-left">
                {tBoard('moveToStage')}
              </SheetTitle>
            </SheetHeader>
            <div className="space-y-2">
              {stages.map((stage) => {
                const isActive = moveDeal?.stage_id === stage.id;
                return (
                  <button
                    key={stage.id}
                    onClick={() => {
                      if (!isActive && moveDealId) {
                        handleDealMoved(moveDealId, stage.id);
                      }
                      setMoveDealId(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg border p-3 transition-colors ${
                      isActive
                        ? 'bg-primary/10 border-primary/20 text-primary cursor-default'
                        : 'bg-card border-border hover:bg-muted text-foreground'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="size-3 shrink-0 rounded-full"
                        style={{ backgroundColor: stage.color }}
                      />
                      <span className="text-sm font-medium">{stage.name}</span>
                    </div>
                    {isActive && (
                      <span className="text-xs font-semibold">
                        {tBoard('currentStage')}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </SheetContent>
        </Sheet>

        <LostReasonModal
          open={!!lostInterceptDealId}
          onOpenChange={(open) => {
            if (!open && !lostInterceptLoading) {
              setLostInterceptDealId(null);
            }
          }}
          onConfirm={handleLostConfirmed}
          loading={lostInterceptLoading}
        />
      </div>
    </PullToRefresh>
  );
}
