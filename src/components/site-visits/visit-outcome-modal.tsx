'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Ban, Flame, Loader2, Snowflake, Sun, UserX } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { VISIT_FEEDBACK_CHIPS } from '@/lib/constants/real-estate';
import type { SiteVisitOutcome } from '@/types';

interface VisitOutcomeModalVisit {
  id: string;
  outcome?: SiteVisitOutcome | null;
  outcome_feedback?: string | null;
  contact?: {
    id: string;
    name?: string | null;
    phone?: string | null;
  } | null;
  property?: {
    id: string;
    title?: string | null;
  } | null;
}

interface VisitOutcomeModalProps {
  visit: VisitOutcomeModalVisit | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

const OUTCOME_OPTIONS: Array<{
  value: SiteVisitOutcome;
  labelKey: string;
  icon: typeof Flame;
  activeClass: string;
}> = [
  {
    value: 'hot',
    labelKey: 'outcomeHot',
    icon: Flame,
    activeClass:
      'border-orange-500/60 bg-orange-500/15 text-orange-700 dark:text-orange-300',
  },
  {
    value: 'warm',
    labelKey: 'outcomeWarm',
    icon: Sun,
    activeClass:
      'border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  {
    value: 'cold',
    labelKey: 'outcomeCold',
    icon: Snowflake,
    activeClass:
      'border-sky-500/60 bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  {
    value: 'not_interested',
    labelKey: 'outcomeNotInterested',
    icon: Ban,
    activeClass: 'border-muted-foreground/50 bg-muted text-foreground',
  },
  {
    value: 'no_show',
    labelKey: 'outcomeNoShow',
    icon: UserX,
    activeClass: 'border-destructive/60 bg-destructive/15 text-destructive',
  },
];

function VisitOutcomeForm({
  visit,
  onOpenChange,
  onSuccess,
}: {
  visit: VisitOutcomeModalVisit;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}) {
  const t = useTranslations('SiteVisits.outcome');
  const queryClient = useQueryClient();
  const [outcome, setOutcome] = useState<SiteVisitOutcome>(
    visit.outcome ?? 'hot'
  );
  const [feedback, setFeedback] = useState(visit.outcome_feedback ?? '');
  const [followUpPreset, setFollowUpPreset] = useState<
    '1d' | '3d' | '7d' | 'none'
  >(
    visit.outcome === 'cold' || visit.outcome === 'not_interested'
      ? 'none'
      : '1d'
  );
  const [advanceDeal, setAdvanceDeal] = useState(
    (visit.outcome ?? 'hot') === 'hot'
  );
  const [saving, setSaving] = useState(false);

  const canAdvance = outcome !== 'no_show' && outcome !== 'not_interested';
  const contactName =
    visit.contact?.name || visit.contact?.phone || t('defaultLead');
  const propertyTitle = visit.property?.title || t('defaultProperty');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const followUpAt =
        followUpPreset === 'none'
          ? null
          : new Date(
              Date.now() +
                (followUpPreset === '1d'
                  ? 24
                  : followUpPreset === '3d'
                    ? 72
                    : 168) *
                  60 *
                  60 *
                  1000
            ).toISOString();
      const res = await fetch(`/api/site-visits/${visit.id}/outcome`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outcome,
          feedback: feedback.trim() || null,
          advance_deal: canAdvance && advanceDeal,
          follow_up_at: followUpAt,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        dealAdvanced?: boolean;
        dealCreated?: boolean;
      };
      if (!res.ok) {
        throw new Error(json.error || t('saveError'));
      }
      toast.success(
        json.dealAdvanced
          ? t('savedAndAdvanced')
          : json.dealCreated
            ? t('savedAndCreatedDeal')
            : t('savedSuccess')
      );
      void queryClient.invalidateQueries({ queryKey: ['site-visits'] });
      void queryClient.invalidateQueries({ queryKey: ['deals'] });
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      onSuccess?.();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('saveError'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{t('title')}</DialogTitle>
        <DialogDescription>
          {t('subtitle', { contact: contactName, property: propertyTitle })}
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-2">
        <Label className="text-xs font-semibold">{t('selectOutcome')}</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {OUTCOME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const selected = outcome === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setOutcome(opt.value);
                  if (opt.value === 'hot') {
                    setAdvanceDeal(true);
                    setFollowUpPreset('1d');
                  } else if (opt.value === 'warm') {
                    setFollowUpPreset('3d');
                  } else if (opt.value === 'no_show') {
                    setAdvanceDeal(false);
                    setFollowUpPreset('1d');
                  } else {
                    setAdvanceDeal(false);
                    setFollowUpPreset('none');
                  }
                }}
                className={cn(
                  'flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors',
                  selected
                    ? opt.activeClass
                    : 'border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                )}
              >
                <Icon className="size-3.5 shrink-0" />
                <span>{t(opt.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label
          htmlFor="visit-outcome-feedback"
          className="text-xs font-semibold"
        >
          {t('feedbackLabel')}
        </Label>
        <Textarea
          id="visit-outcome-feedback"
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder={t('feedbackPlaceholder')}
          rows={3}
          maxLength={2000}
          className="text-xs"
        />
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {VISIT_FEEDBACK_CHIPS.map((chip) => {
            const active = feedback.toLowerCase().includes(chip.toLowerCase());
            return (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  setFeedback((prev) => {
                    const trimmed = prev.trim();
                    if (trimmed.toLowerCase().includes(chip.toLowerCase())) {
                      return prev;
                    }
                    return trimmed ? `${trimmed}; ${chip}` : chip;
                  });
                }}
                className={cn(
                  'rounded-full border px-2 py-0.5 text-[11px] transition-colors',
                  active
                    ? 'border-primary/60 bg-primary/10 text-primary'
                    : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                )}
              >
                + {chip}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold">{t('followUpLabel')}</Label>
        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              ['1d', 'followUpTomorrow'],
              ['3d', 'followUpThreeDays'],
              ['7d', 'followUpNextWeek'],
              ['none', 'followUpNone'],
            ] as const
          ).map(([key, labelKey]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFollowUpPreset(key)}
              className={cn(
                'rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors',
                followUpPreset === key
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border bg-card text-muted-foreground hover:bg-muted/60'
              )}
            >
              {t(labelKey)}
            </button>
          ))}
        </div>
      </div>

      {canAdvance && (
        <div className="border-border/70 bg-muted/30 flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
          <div className="space-y-0.5">
            <Label
              htmlFor="visit-advance-deal"
              className="cursor-pointer text-xs font-semibold"
            >
              {t('advanceDealLabel')}
            </Label>
            <p className="text-muted-foreground text-[11px]">
              {t('advanceDealHint')}
            </p>
          </div>
          <Switch
            id="visit-advance-deal"
            checked={advanceDeal}
            onCheckedChange={setAdvanceDeal}
          />
        </div>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          disabled={saving}
        >
          {t('cancel')}
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
          {t('saveBtn')}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function VisitOutcomeModal({
  visit,
  open,
  onOpenChange,
  onSuccess,
}: VisitOutcomeModalProps) {
  return (
    <Dialog open={open && Boolean(visit)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {visit && (
          <VisitOutcomeForm
            key={`${visit.id}-${visit.outcome ?? 'new'}`}
            visit={visit}
            onOpenChange={onOpenChange}
            onSuccess={onSuccess}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
