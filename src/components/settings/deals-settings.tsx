'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Coins, Loader2, Plus, Trash2, ListChecks } from 'lucide-react';

import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { CURRENCIES } from '@/lib/currency';
import { Button } from '@/components/ui/button';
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
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { useTranslations } from 'next-intl';
import { SettingsPanelHead } from './settings-panel-head';

/**
 * Deals settings — account-wide default currency.
 *
 * One currency per account (issue #218): the chosen code seeds new
 * deals and formats every aggregated total. Existing deals keep their
 * own saved currency. Writes go straight to `accounts.default_currency`;
 * the `accounts_update` RLS policy (017) already restricts that to
 * admins+, so non-admins see a disabled, read-only control.
 */
export function DealsSettings() {
  const supabase = createClient();
  const {
    accountId,
    defaultCurrency,
    canEditSettings,
    profileLoading,
    refreshProfile,
  } = useAuth();

  const [selected, setSelected] = useState(defaultCurrency);
  const [brokeragePct, setBrokeragePct] = useState<number | ''>('');
  const [initialBrokeragePct, setInitialBrokeragePct] = useState<number | ''>(
    ''
  );
  const [saving, setSaving] = useState(false);
  const [lostReasons, setLostReasons] = useState<
    Array<{ id: string; label: string; position: number; is_active: boolean }>
  >([]);
  const [newReasonLabel, setNewReasonLabel] = useState('');
  const [reasonBusy, setReasonBusy] = useState<string | null>(null);
  const t = useTranslations('Settings.deals');

  // Keep the select in sync once the profile (and its account default)
  // resolves, and after a save round-trips through refreshProfile.
  useEffect(() => {
    setSelected(defaultCurrency);
  }, [defaultCurrency]);

  useEffect(() => {
    if (!accountId) return;
    const fetchBrokerage = async () => {
      const { data } = await supabase
        .from('accounts')
        .select('settings')
        .eq('id', accountId)
        .single();
      const pct = (data?.settings as Record<string, unknown> | null)
        ?.brokerage_pct;
      const val = typeof pct === 'number' ? pct : '';
      setBrokeragePct(val);
      setInitialBrokeragePct(val);
    };
    const fetchLostReasons = async () => {
      const { data } = await supabase
        .from('lost_reasons')
        .select('id, label, position, is_active')
        .eq('account_id', accountId)
        .order('position', { ascending: true });
      setLostReasons(
        (data as Array<{
          id: string;
          label: string;
          position: number;
          is_active: boolean;
        }> | null) ?? []
      );
    };
    void fetchBrokerage();
    void fetchLostReasons();
  }, [accountId, supabase]);

  async function handleAddLostReason() {
    const label = newReasonLabel.trim();
    if (!accountId || !label) return;
    setReasonBusy('new');
    const nextPos =
      lostReasons.length > 0
        ? Math.max(...lostReasons.map((r) => r.position)) + 1
        : 0;
    const { data, error } = await supabase
      .from('lost_reasons')
      .insert({
        account_id: accountId,
        label,
        position: nextPos,
        is_active: true,
      })
      .select('id, label, position, is_active')
      .single();
    setReasonBusy(null);
    if (error || !data) {
      toast.error('Failed to add lost reason');
      return;
    }
    setLostReasons((prev) => [...prev, data]);
    setNewReasonLabel('');
    toast.success('Lost reason added');
  }

  async function handleToggleLostReason(id: string, active: boolean) {
    setReasonBusy(id);
    const { error } = await supabase
      .from('lost_reasons')
      .update({ is_active: active })
      .eq('id', id)
      .eq('account_id', accountId);
    setReasonBusy(null);
    if (error) {
      toast.error('Failed to update lost reason');
      return;
    }
    setLostReasons((prev) =>
      prev.map((r) => (r.id === id ? { ...r, is_active: active } : r))
    );
  }

  async function handleDeleteLostReason(id: string) {
    setReasonBusy(id);
    const { error } = await supabase
      .from('lost_reasons')
      .delete()
      .eq('id', id)
      .eq('account_id', accountId);
    setReasonBusy(null);
    if (error) {
      toast.error('Failed to remove lost reason');
      return;
    }
    setLostReasons((prev) => prev.filter((r) => r.id !== id));
    toast.success('Lost reason removed');
  }

  const dirty =
    selected !== defaultCurrency || brokeragePct !== initialBrokeragePct;

  async function handleSave() {
    if (!accountId || !dirty) return;
    setSaving(true);

    try {
      const res = await fetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          default_currency: selected,
          settings: {
            brokerage_pct: brokeragePct === '' ? null : Number(brokeragePct),
          },
        }),
      });
      if (!res.ok) {
        toast.error(t('saveFailed'));
        return;
      }
      // Pull the new value back into the auth context so the deal form
      // and every total pick it up without a full reload.
      await refreshProfile();
      setInitialBrokeragePct(brokeragePct);
      toast.success(t('saveSuccess'));
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="animate-in fade-in-50 max-w-2xl duration-200">
      <SettingsPanelHead title={t('title')} description={t('description')} />
      <Card>
        <CardHeader>
          <CardTitle className="text-foreground flex items-center gap-2">
            <Coins className="text-primary size-4" />
            {t('defaultCurrency')}
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            {t('defaultCurrencyDesc')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-2 sm:max-w-xs">
            <Label className="text-muted-foreground">
              {t('currencyLabel')}
            </Label>
            <Select
              value={selected}
              onValueChange={(v) => v && setSelected(v)}
              disabled={!canEditSettings || profileLoading}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CURRENCIES.map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {c.code} — {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!canEditSettings && (
              <p className="text-muted-foreground text-xs">
                {t('adminOnlyHint')}
              </p>
            )}
          </div>

          <div className="grid gap-2 sm:max-w-xs">
            <Label className="text-muted-foreground">
              {t('defaultBrokerage')}
            </Label>
            <Input
              type="number"
              min={0}
              max={100}
              step={0.1}
              value={brokeragePct}
              onChange={(e) =>
                setBrokeragePct(
                  e.target.value === '' ? '' : Number(e.target.value)
                )
              }
              disabled={!canEditSettings || profileLoading}
              placeholder={t('brokeragePlaceholder')}
            />
            <p className="text-muted-foreground text-xs">
              Used to estimate brokerage earnings on the pipeline board.
            </p>
          </div>

          {canEditSettings && (
            <Button
              onClick={handleSave}
              disabled={saving || !dirty}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {saving ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  {t('saving')}
                </>
              ) : (
                t('save')
              )}
            </Button>
          )}
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-foreground flex items-center gap-2">
            <ListChecks className="text-primary size-4" />
            Deal Lost Reasons
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            Customize the dropdown reasons shown when agents mark a deal as
            Lost.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {canEditSettings && (
            <div className="flex gap-2">
              <Input
                value={newReasonLabel}
                onChange={(e) => setNewReasonLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddLostReason();
                  }
                }}
                placeholder="Add a lost reason (e.g. Possession timeline mismatch)"
                disabled={reasonBusy === 'new'}
              />
              <Button
                type="button"
                onClick={() => void handleAddLostReason()}
                disabled={reasonBusy === 'new' || !newReasonLabel.trim()}
              >
                {reasonBusy === 'new' ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Plus className="size-4" />
                )}
                Add
              </Button>
            </div>
          )}

          {lostReasons.length === 0 ? (
            <p className="text-muted-foreground text-xs">
              No lost reasons configured yet.
            </p>
          ) : (
            <ul className="border-border divide-border divide-y rounded-md border">
              {lostReasons.map((reason) => (
                <li
                  key={reason.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                >
                  <span
                    className={
                      reason.is_active
                        ? 'text-foreground'
                        : 'text-muted-foreground line-through'
                    }
                  >
                    {reason.label}
                  </span>
                  {canEditSettings && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={reasonBusy === reason.id}
                        onClick={() =>
                          void handleToggleLostReason(
                            reason.id,
                            !reason.is_active
                          )
                        }
                        className="h-7 px-2 text-xs"
                      >
                        {reason.is_active ? 'Active' : 'Hidden'}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={reasonBusy === reason.id}
                        onClick={() => void handleDeleteLostReason(reason.id)}
                        className="text-muted-foreground hover:text-destructive"
                        aria-label={`Delete ${reason.label}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
