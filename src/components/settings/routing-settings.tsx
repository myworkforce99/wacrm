'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { EmptyIllustration } from '@/components/visuals';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { RequireRole } from '@/components/auth/require-role';

import { SettingsPanelHead } from './settings-panel-head';
import {
  ROUTING_RULE_PRESETS,
  type RoutingRulePreset,
} from '@/lib/constants/real-estate';
import type { AccountMember, LeadRoutingRule } from '@/types';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export function RoutingSettings() {
  const [rules, setRules] = useState<LeadRoutingRule[]>([]);
  const [members, setMembers] = useState<AccountMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [autoRoundRobin, setAutoRoundRobin] = useState(false);
  const [savingAutoRR, setSavingAutoRR] = useState(false);

  const load = useCallback(async () => {
    try {
      const [rulesRes, membersRes, accountRes] = await Promise.all([
        fetch('/api/account/routing-rules', { cache: 'no-store' }),
        fetch('/api/account/members', { cache: 'no-store' }),
        fetch('/api/account', { cache: 'no-store' }),
      ]);
      if (!rulesRes.ok) throw new Error('Failed to load rules');
      const rulesData = await rulesRes.json();
      setRules(rulesData.routing_rules || []);
      if (accountRes.ok) {
        const accountData = await accountRes.json();
        const settings = accountData?.account?.settings as
          Record<string, unknown> | undefined;
        setAutoRoundRobin(settings?.auto_round_robin_on_ingest === true);
      }
      if (membersRes.ok) {
        const membersData = await membersRes.json();
        setMembers(
          ((membersData.members || []) as AccountMember[]).filter(
            (m) => m.role !== 'viewer'
          )
        );
      }
    } catch {
      toast.error('Network Error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const memberNameByUserId = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) {
      map.set(m.user_id, m.full_name || m.email || m.user_id);
    }
    return map;
  }, [members]);

  async function handleQuickAddPreset(preset: RoutingRulePreset) {
    const exists = rules.some(
      (r) =>
        r.condition_type === preset.condition_type &&
        r.condition_value.toLowerCase() === preset.condition_value.toLowerCase()
    );
    if (exists) {
      toast.info(`"${preset.label}" already exists`);
      return;
    }
    try {
      const res = await fetch('/api/account/routing-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          priority: preset.priority,
          condition_type: preset.condition_type,
          condition_value: preset.condition_value,
          action_type: preset.action_type,
          action_value: preset.action_value,
          is_active: true,
        }),
      });
      if (!res.ok) throw new Error('Failed to create preset rule');
      toast.success(`Added rule: ${preset.label}`);
      await load();
    } catch {
      toast.error('Could not add preset rule');
    }
  }

  async function handleToggleAutoRoundRobin(checked: boolean) {
    setSavingAutoRR(true);
    setAutoRoundRobin(checked);
    try {
      const res = await fetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settings: { auto_round_robin_on_ingest: checked },
        }),
      });
      if (!res.ok) throw new Error('Failed to save setting');
      toast.success(
        checked
          ? 'Auto round-robin enabled for incoming portal leads'
          : 'Auto round-robin disabled'
      );
    } catch {
      setAutoRoundRobin(!checked);
      toast.error('Could not update auto round-robin setting');
    } finally {
      setSavingAutoRR(false);
    }
  }

  async function handleToggleActive(rule: LeadRoutingRule, checked: boolean) {
    setTogglingId(rule.id);
    setRules((prev) =>
      prev.map((r) => (r.id === rule.id ? { ...r, is_active: checked } : r))
    );
    try {
      const res = await fetch(`/api/account/routing-rules/${rule.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: checked }),
      });
      if (!res.ok) throw new Error('Failed to update rule');
      toast.success(checked ? 'Rule enabled' : 'Rule paused');
    } catch {
      setRules((prev) =>
        prev.map((r) =>
          r.id === rule.id ? { ...r, is_active: rule.is_active } : r
        )
      );
      toast.error('Failed to update rule');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDelete(rule: LeadRoutingRule) {
    setDeleting(rule.id);
    try {
      const res = await fetch(`/api/account/routing-rules/${rule.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to delete rule');
      toast.success('Rule deleted');
      setRules((prev) => prev.filter((r) => r.id !== rule.id));
    } catch {
      toast.error('Failed to delete rule');
    } finally {
      setDeleting(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="text-primary size-6 animate-spin" />
      </div>
    );
  }

  function getConditionText(r: LeadRoutingRule) {
    switch (r.condition_type) {
      case 'source':
        return `Source matches '${r.condition_value}'`;
      case 'budget_gte':
        return `Budget >= ${r.condition_value}`;
      case 'budget_lte':
        return `Budget <= ${r.condition_value}`;
      case 'location_contains':
        return `Location contains '${r.condition_value}'`;
      case 'configuration':
        return `Configuration is '${r.condition_value}'`;
      default:
        return `${r.condition_type} = ${r.condition_value}`;
    }
  }

  function getActionText(r: LeadRoutingRule) {
    switch (r.action_type) {
      case 'assign_to_agent': {
        const name = memberNameByUserId.get(r.action_value);
        return `Assign to Teammate: ${name ?? r.action_value}`;
      }
      case 'assign_to_role':
        return `Assign to Role (Round Robin): ${r.action_value}`;
      default:
        return `${r.action_type}: ${r.action_value}`;
    }
  }

  return (
    <section className="animate-in fade-in-50 space-y-6 duration-200">
      <SettingsPanelHead
        title="Lead Routing Rules"
        description="Automatically assign new incoming portal, CP, and ad leads by source, location, or budget (highest priority runs first)."
        action={
          <RequireRole min="admin">
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" />
              Add Rule
            </Button>
          </RequireRole>
        }
      />

      <Card className="mb-4">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-foreground text-sm font-medium">
              Auto round-robin unassigned portal leads
            </p>
            <p className="text-muted-foreground text-xs">
              Distribute new 99acres, MagicBricks, Housing.com, Meta, and
              webhook leads evenly across available agents even when no custom
              rules match.
            </p>
          </div>
          <RequireRole min="admin">
            <Switch
              checked={autoRoundRobin}
              disabled={savingAutoRR || loading}
              onCheckedChange={(checked) =>
                void handleToggleAutoRoundRobin(checked)
              }
              aria-label="Toggle auto round-robin"
            />
          </RequireRole>
        </CardContent>
      </Card>

      <RequireRole min="admin">
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          <span className="text-muted-foreground mr-1 text-xs font-medium">
            Quick-add rule:
          </span>
          {ROUTING_RULE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => void handleQuickAddPreset(preset)}
              className="border-border bg-muted/40 text-foreground hover:border-primary/50 hover:bg-primary/10 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors"
            >
              + {preset.label}
            </button>
          ))}
        </div>
      </RequireRole>

      {rules.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-10 text-center">
            <EmptyIllustration
              variant="routing-rules-empty"
              className="mb-2 h-20 md:h-24"
            />
            <p className="text-muted-foreground mt-2 text-sm">
              No routing rules
            </p>
            <p className="text-muted-foreground mt-1 text-xs">
              Create a rule to automate lead assignment.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <ul className="divide-border divide-y">
              {[...rules]
                .sort((a, b) => b.priority - a.priority)
                .map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-foreground truncate text-sm font-medium">
                          {getConditionText(r)}
                        </span>
                        {!r.is_active && (
                          <Badge className="border-border bg-muted text-muted-foreground text-[10px] tracking-wide uppercase">
                            Paused
                          </Badge>
                        )}
                        <Badge variant="outline" className="text-[10px]">
                          Priority {r.priority}
                        </Badge>
                      </div>
                      <p className="text-primary mt-1 text-xs font-medium">
                        {getActionText(r)}
                      </p>
                    </div>

                    <RequireRole min="admin">
                      <div className="flex items-center gap-3 self-start sm:self-auto">
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={r.is_active}
                            disabled={togglingId === r.id}
                            onCheckedChange={(checked) =>
                              void handleToggleActive(r, checked)
                            }
                            aria-label="Toggle rule active"
                          />
                          <span className="text-muted-foreground text-xs">
                            {r.is_active ? 'Active' : 'Paused'}
                          </span>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDelete(r)}
                          disabled={deleting === r.id}
                          className="border-red-500/40 bg-red-500/10 text-red-600 hover:border-red-500/60 hover:bg-red-500/20 hover:text-red-700 dark:text-red-300 dark:hover:text-red-200"
                        >
                          {deleting === r.id ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Trash2 className="size-4" />
                          )}
                          Delete
                        </Button>
                      </div>
                    </RequireRole>
                  </li>
                ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <CreateRuleDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={load}
        members={members}
      />
    </section>
  );
}

function CreateRuleDialog({
  open,
  onOpenChange,
  onCreated,
  members,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
  members: AccountMember[];
}) {
  const [priority, setPriority] = useState('10');
  const [conditionType, setConditionType] = useState('source');
  const [conditionValue, setConditionValue] = useState('');
  const [actionType, setActionType] = useState('assign_to_agent');
  const [actionValue, setActionValue] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function reset() {
    setPriority('10');
    setConditionType('source');
    setConditionValue('');
    setActionType('assign_to_agent');
    setActionValue('');
    setSubmitting(false);
  }

  async function handleCreate() {
    if (!conditionValue.trim())
      return toast.error('Condition value is required');
    if (!actionValue.trim())
      return toast.error('Target agent or role is required');

    setSubmitting(true);
    try {
      const parsedPriority = Number.parseInt(priority, 10);
      const res = await fetch('/api/account/routing-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          priority: Number.isFinite(parsedPriority) ? parsedPriority : 0,
          condition_type: conditionType,
          condition_value: conditionValue.trim(),
          action_type: actionType,
          action_value: actionValue.trim(),
          is_active: true,
        }),
      });
      if (!res.ok) throw new Error('Failed to create rule');
      toast.success('Rule created');
      onCreated();
      onOpenChange(false);
    } catch {
      toast.error('Failed to create rule');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="border-border bg-popover max-h-[85vh] w-full max-w-[95vw] overflow-x-hidden overflow-y-auto p-4 sm:max-w-md sm:p-6">
        <DialogHeader>
          <DialogTitle>New Routing Rule</DialogTitle>
          <DialogDescription>
            Create a rule to auto-assign incoming leads.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Priority (Higher runs first)</Label>
            <Input
              type="number"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Condition Type</Label>
            <Select
              value={conditionType}
              onValueChange={(v) => setConditionType(v || 'source')}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="source">
                  Source (e.g. 99acres, Meta, Channel Partner)
                </SelectItem>
                <SelectItem value="budget_gte">
                  Budget &gt;= (e.g. 5000000)
                </SelectItem>
                <SelectItem value="budget_lte">
                  Budget &lt;= (e.g. 20000000)
                </SelectItem>
                <SelectItem value="location_contains">
                  Location Contains (e.g. Powai, Mumbai)
                </SelectItem>
                <SelectItem value="configuration">
                  Configuration (e.g. 3BHK)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Condition Value</Label>
            <Input
              value={conditionValue}
              onChange={(e) => setConditionValue(e.target.value)}
              placeholder={
                conditionType === 'source'
                  ? '99acres or Meta'
                  : conditionType === 'configuration'
                    ? '3BHK'
                    : conditionType === 'location_contains'
                      ? 'Powai'
                      : '5000000'
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label>Action Type</Label>
            <Select
              value={actionType}
              onValueChange={(v) => {
                const nextType = v || 'assign_to_agent';
                setActionType(nextType);
                setActionValue(nextType === 'assign_to_role' ? 'agent' : '');
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="assign_to_agent">
                  Assign to Teammate
                </SelectItem>
                <SelectItem value="assign_to_role">
                  Assign to Role (Round Robin)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>
              {actionType === 'assign_to_agent'
                ? 'Teammate'
                : 'Role (Round Robin)'}
            </Label>
            {actionType === 'assign_to_agent' ? (
              <Select
                value={actionValue}
                onValueChange={(v) => setActionValue(v || '')}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose teammate..." />
                </SelectTrigger>
                <SelectContent>
                  {members.map((m) => (
                    <SelectItem key={m.user_id} value={m.user_id}>
                      {m.full_name || m.email || m.user_id} ({m.role}
                      {m.is_available === false ? ' · On Leave' : ''})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Select
                value={actionValue || 'agent'}
                onValueChange={(v) => setActionValue(v || 'agent')}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="agent">Agents (Round Robin)</SelectItem>
                  <SelectItem value="admin">Admins (Round Robin)</SelectItem>
                  <SelectItem value="owner">Owner</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={submitting}>
            {submitting ? 'Creating...' : 'Create Rule'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
