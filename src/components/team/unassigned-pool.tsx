'use client';

import { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  UserPlus,
  ChevronRight,
  Inbox,
  ArrowRight,
  Shuffle,
} from 'lucide-react';
import { SourceBadge } from '@/components/ui/source-badge';
import Link from 'next/link';
import { vibrate } from '@/lib/utils/vibrate';
import { formatPhoneDisplay } from '@/lib/whatsapp/phone-utils';
import { formatDate } from '@/lib/date';
import { useQueryClient } from '@tanstack/react-query';

type UnassignedLead = {
  id: string;
  name: string | null;
  phone: string | null;
  created_at: string;
  lead_details?: { source?: string } | null;
};

export function UnassignedPool() {
  const t = useTranslations('Team.unassignedPool');
  const queryClient = useQueryClient();
  const [leads, setLeads] = useState<UnassignedLead[]>([]);
  const [agents, setAgents] = useState<
    { id: string; name: string; openCount: number }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);
  const supabase = createClient();

  const fetchPool = useCallback(async () => {
    try {
      const res = await fetch('/api/contacts?unassigned=true');
      if (res.ok) {
        const data = await res.json();
        setLeads(data.contacts || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAgents = useCallback(async () => {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('user_id, full_name, is_available')
      .in('account_role', ['owner', 'admin', 'agent']);

    if (profiles) {
      const agentIds = profiles.map((p) => p.user_id);
      const { data: convs } = await supabase
        .from('conversations')
        .select('assigned_agent_id')
        .in('assigned_agent_id', agentIds)
        .eq('status', 'open');

      const counts = new Map<string, number>();
      convs?.forEach((c) => {
        if (c.assigned_agent_id) {
          counts.set(
            c.assigned_agent_id,
            (counts.get(c.assigned_agent_id) || 0) + 1
          );
        }
      });

      const enriched = profiles
        .filter((p) => p.is_available)
        .map((p) => ({
          id: p.user_id,
          name: p.full_name || 'Agent',
          openCount: counts.get(p.user_id) || 0,
        }))
        .sort((a, b) => a.openCount - b.openCount);

      setAgents(enriched);
    }
  }, [supabase]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchPool();
      void fetchAgents();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchPool, fetchAgents]);

  // Realtime subscription: auto-refresh pool and agent counts when any conversation is claimed or reassigned
  useEffect(() => {
    const channel = supabase
      .channel(`team-unassigned-pool-${Math.random().toString(36).slice(2, 9)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversations' },
        () => {
          void fetchPool();
          void fetchAgents();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, fetchPool, fetchAgents]);

  const openAssignSheet = (leadId: string) => {
    setSelectedLead(leadId);
    setSheetOpen(true);
  };

  const assignLead = async (agentId: string) => {
    if (!selectedLead) return;
    setAssigning(true);
    vibrate(50);
    try {
      const res = await fetch('/api/contacts/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reassign',
          target_agent_id: agentId,
          contact_ids: [selectedLead],
        }),
      });

      if (!res.ok) throw new Error('Failed to assign');

      toast.success(t('toastSuccess'));
      setSheetOpen(false);
      setSelectedLead(null);
      void fetchPool();
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    } catch {
      toast.error(t('toastError'));
    } finally {
      setAssigning(false);
    }
  };

  const autoDistributeAll = async () => {
    if (leads.length === 0) return;
    setAssigning(true);
    vibrate(50);
    try {
      const res = await fetch('/api/contacts/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reassign',
          round_robin: true,
          contact_ids: leads.map((l) => l.id),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to assign');
      toast.success(`Auto-assigned ${json.updated ?? leads.length} leads`);
      void fetchPool();
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('toastError'));
    } finally {
      setAssigning(false);
    }
  };

  if (loading) return null;
  if (leads.length === 0) return null;

  return (
    <div className="mb-6 rounded-xl border border-amber-200/80 bg-amber-50/60 p-4 shadow-xs dark:border-amber-900/50 dark:bg-amber-950/25">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-400">
            <Inbox className="size-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-amber-900 dark:text-amber-300">
              {t('title')}
            </h3>
            <p className="text-xs text-amber-700/90 dark:text-amber-400/90">
              {t('badge', { count: leads.length })}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {agents.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={assigning}
              onClick={() => void autoDistributeAll()}
              className="h-7 gap-1 border-amber-300 bg-white/80 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <Shuffle className="size-3" />
              Auto-Assign All
            </Button>
          )}
          <Link
            href="/contacts?unassigned=true"
            className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:text-amber-950 hover:underline dark:text-amber-400 dark:hover:text-amber-300"
          >
            {t('viewAll')}
            <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {leads.slice(0, 4).map((lead) => {
          const nameDigits = lead.name?.replace(/\D/g, '') ?? '';
          const phoneDigits = lead.phone?.replace(/\D/g, '') ?? '';
          const isPhoneOnlyName =
            !lead.name || (Boolean(phoneDigits) && nameDigits === phoneDigits);
          const displayName = isPhoneOnlyName
            ? lead.phone
              ? formatPhoneDisplay(lead.phone)
              : t('sourceUnknown')
            : lead.name;

          return (
            <div
              key={lead.id}
              className="border-border bg-card flex min-w-0 flex-col justify-between rounded-lg border p-3 shadow-xs transition-shadow hover:shadow-md"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-foreground truncate text-sm font-semibold">
                    {displayName}
                  </p>
                  {lead.lead_details?.source && (
                    <SourceBadge source={lead.lead_details.source} />
                  )}
                </div>
                <p className="text-muted-foreground text-xs">
                  {!isPhoneOnlyName && lead.phone && (
                    <span className="mr-2 font-mono">
                      {formatPhoneDisplay(lead.phone)}
                    </span>
                  )}
                  <span>{formatDate(lead.created_at, 'numeric')}</span>
                </p>
              </div>

              <Button
                size="sm"
                variant="outline"
                className="mt-3 min-h-11 w-full gap-1.5 text-xs font-medium sm:min-h-9"
                onClick={() => openAssignSheet(lead.id)}
              >
                <UserPlus className="text-primary size-3.5" />
                {t('assignBtn')}
              </Button>
            </div>
          );
        })}
      </div>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="right"
          className="bg-popover border-border flex max-h-dvh w-full max-w-full flex-col overflow-hidden p-0 sm:max-w-md"
        >
          <SheetHeader className="border-border/50 shrink-0 border-b px-5 pt-5 pb-4">
            <SheetTitle>{t('sheetTitle')}</SheetTitle>
          </SheetHeader>
          <div className="flex flex-1 flex-col gap-2 overflow-y-auto px-5 py-4 pb-8">
            {agents.map((agent) => (
              <button
                key={agent.id}
                onClick={() => assignLead(agent.id)}
                disabled={assigning}
                className="hover:bg-muted/60 border-border flex items-center justify-between rounded-lg border p-3 text-left transition-colors disabled:opacity-50"
              >
                <div className="flex flex-col">
                  <span className="text-foreground text-sm font-semibold">
                    {agent.name}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {t('openLeads', { count: agent.openCount })}
                  </span>
                </div>
                <ChevronRight className="text-muted-foreground size-4" />
              </button>
            ))}
            {agents.length === 0 && (
              <p className="text-muted-foreground py-8 text-center text-sm">
                {t('noAgents')}
              </p>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
