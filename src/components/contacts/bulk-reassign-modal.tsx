'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Shuffle } from 'lucide-react';

interface AgentOption {
  id: string;
  name: string;
  isAvailable: boolean;
  openCount: number;
}

export function BulkReassignModal({
  open,
  onOpenChange,
  selectedIds,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedIds: string[];
  onSuccess: () => void;
}) {
  const t = useTranslations('Contacts.bulkReassign');
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const supabase = createClient();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!open) return;
    let active = true;
    async function loadAgents() {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('user_id, full_name, is_available')
        .in('account_role', ['owner', 'admin', 'agent']);
      if (!active || !profiles) return;

      const userIds = profiles.map((p) => p.user_id).filter(Boolean);
      const counts = new Map<string, number>();
      if (userIds.length > 0) {
        const { data: convs } = await supabase
          .from('conversations')
          .select('assigned_agent_id')
          .in('assigned_agent_id', userIds)
          .eq('status', 'open');
        for (const c of convs ?? []) {
          if (c.assigned_agent_id) {
            counts.set(
              c.assigned_agent_id,
              (counts.get(c.assigned_agent_id) ?? 0) + 1
            );
          }
        }
      }

      if (!active) return;
      setAgents(
        profiles
          .map((p) => ({
            id: p.user_id,
            name: p.full_name || 'Member',
            isAvailable: p.is_available !== false,
            openCount: counts.get(p.user_id) ?? 0,
          }))
          .sort((a, b) => a.openCount - b.openCount)
      );
    }
    void loadAgents();
    return () => {
      active = false;
    };
  }, [open, supabase]);

  async function submitReassign(payload: {
    target_agent_id?: string;
    round_robin?: boolean;
  }) {
    setLoading(true);
    try {
      const res = await fetch('/api/contacts/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reassign',
          ...payload,
          contact_ids: selectedIds,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to reassign');
      toast.success(
        t('success', { count: json.updated ?? selectedIds.length })
      );
      onSuccess();
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('error'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full max-w-[95vw] p-4 sm:max-w-md sm:p-6">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>
            {t('description', { count: selectedIds.length })}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-3">
          <div>
            <label className="mb-1 block text-sm font-medium">
              {t('selectAgent')}
            </label>
            <select
              className="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-10 w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
              value={selectedAgent}
              onChange={(e) => setSelectedAgent(e.target.value)}
            >
              <option value="">{t('placeholder')}</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.openCount} open
                  {!a.isAvailable ? ' · On Leave' : ''})
                </option>
              ))}
            </select>
          </div>

          <Button
            type="button"
            variant="secondary"
            className="w-full gap-1.5 text-xs"
            disabled={loading || selectedIds.length === 0}
            onClick={() => void submitReassign({ round_robin: true })}
          >
            <Shuffle className="size-3.5" />
            Auto-Distribute via Routing Rules / Round-Robin
          </Button>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            {t('cancel')}
          </Button>
          <Button
            onClick={() =>
              void submitReassign({ target_agent_id: selectedAgent })
            }
            disabled={!selectedAgent || loading}
          >
            {t('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
