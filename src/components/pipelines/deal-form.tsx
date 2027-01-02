'use client';

/**
 * DealForm
 *
 * Side Sheet for creating and editing deals.
 * Real estate enhancements:
 *  - Contact card showing buyer phone and location preference
 *  - 1-click Schedule Site Visit for the selected buyer
 *  - Live ₹ INR formatting preview and brokerage commission preview
 *  - Supports text budget parsing via parseBudget()
 *  - Status actions: Mark as Won (with 6s undo), Mark as Lost (via LostReasonModal), Reopen
 */

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { canManageMembers } from '@/lib/auth/roles';
import { CURRENCIES, formatCurrency, formatINR } from '@/lib/currency';
import { parseBudget } from '@/lib/contacts/parse-budget';
import {
  getAgentAssignedContactIds,
  buildAgentContactFilter,
} from '@/lib/contacts/agent-scoping';
import { DealFormSchema, type DealFormValues } from '@/lib/schemas/deal';
import type {
  Contact,
  Conversation,
  Deal,
  DealStatus,
  PipelineStage,
  Profile,
  Property,
} from '@/types';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Check,
  X,
  Trash2,
  MessageCircle,
  IndianRupee,
  Loader2,
  RotateCcw,
  CalendarPlus,
  Phone,
  Sparkles,
  Lock,
} from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { LostReasonModal } from '@/components/pipelines/lost-reason-modal';

type ExtendedContact = Contact & {
  lead_details?: { location_preference?: string; source?: string } | null;
};

interface DealFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deal?: Deal | null;
  pipelineId: string;
  stages: PipelineStage[];
  defaultStageId?: string;
  onSaved: () => void;
  onScheduleVisit?: (contactId: string) => void;
  readOnly?: boolean;
}

export function DealForm({
  open,
  onOpenChange,
  deal,
  pipelineId,
  stages,
  defaultStageId,
  onSaved,
  onScheduleVisit,
  readOnly = false,
}: DealFormProps) {
  const t = useTranslations('Pipelines.form');
  const supabase = createClient();
  const { accountId, accountRole, profile, user, defaultCurrency } = useAuth();
  const isManager = accountRole ? canManageMembers(accountRole) : false;
  const isReadOnly = readOnly || accountRole === 'viewer';
  const queryClient = useQueryClient();

  const [brokeragePct, setBrokeragePct] = useState<number | null>(null);
  const [contacts, setContacts] = useState<ExtendedContact[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [linkedConversation, setLinkedConversation] =
    useState<Conversation | null>(null);

  const [saving, setSaving] = useState(false);
  const [statusAction, setStatusAction] = useState<DealStatus | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Lost-reason modal state
  const [lostModalOpen, setLostModalOpen] = useState(false);
  const [lostLoading, setLostLoading] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    control,
    formState: { errors },
  } = useForm<DealFormValues>({
    resolver: zodResolver(DealFormSchema),
    defaultValues: {
      title: '',
      value: '',
      currency: defaultCurrency,
      contact_id: '',
      stage_id: defaultStageId || stages[0]?.id || '',
      assigned_to: !isManager && profile?.id ? profile.id : '',
      expected_close_date: '',
      notes: '',
      token_amount: '',
      commission_pct: '',
      commission_status: 'pending',
      channel_partner_name: '',
      property_id: '',
    },
  });

  const contactId = useWatch({ control, name: 'contact_id' });
  const propertyId = useWatch({ control, name: 'property_id' });
  const rawValue = useWatch({ control, name: 'value' });
  const rawCommissionPct = useWatch({ control, name: 'commission_pct' });
  const commissionStatusWatch = useWatch({
    control,
    name: 'commission_status',
  });
  const channelPartnerNameWatch = useWatch({
    control,
    name: 'channel_partner_name',
  });
  const currencyWatch = useWatch({ control, name: 'currency' });
  const currency = currencyWatch || defaultCurrency;
  const title = useWatch({ control, name: 'title' });
  const stageId = useWatch({ control, name: 'stage_id' });
  const assignedToWatch = useWatch({ control, name: 'assigned_to' });
  const expectedCloseDate = useWatch({
    control,
    name: 'expected_close_date',
  });

  // Reset the form fields every time the sheet opens or its input props change
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      setConfirmDelete(false);
    }, 0);
    if (deal) {
      reset({
        title: deal.title,
        value: deal.value != null ? String(deal.value) : '',
        currency: deal.currency || defaultCurrency,
        contact_id: deal.contact_id ?? '',
        stage_id: deal.stage_id,
        assigned_to: deal.assigned_to ?? '',
        expected_close_date: deal.expected_close_date ?? '',
        notes: deal.notes ?? '',
        token_amount:
          deal.token_amount != null ? String(deal.token_amount) : '',
        commission_pct:
          deal.commission_pct != null ? String(deal.commission_pct) : '',
        commission_status: deal.commission_status ?? 'pending',
        channel_partner_name: deal.channel_partner_name ?? '',
        property_id: deal.property_id ?? '',
      });
    } else {
      reset({
        title: '',
        value: '',
        currency: defaultCurrency,
        contact_id: '',
        stage_id: defaultStageId || stages[0]?.id || '',
        assigned_to: !isManager && profile?.id ? profile.id : '',
        expected_close_date: '',
        notes: '',
        token_amount: '',
        commission_pct: '',
        commission_status: 'pending',
        channel_partner_name: '',
        property_id: '',
      });
    }
    return () => clearTimeout(timer);
  }, [
    open,
    deal,
    defaultStageId,
    stages,
    defaultCurrency,
    isManager,
    profile?.id,
    reset,
  ]);

  // Load account settings (brokerage %)
  useEffect(() => {
    if (!accountId) return;
    const timer = setTimeout(() => {
      void (async () => {
        const { data: accountRow } = await supabase
          .from('accounts')
          .select('settings')
          .eq('id', accountId)
          .single();
        const pct =
          ((accountRow?.settings as Record<string, unknown> | null)
            ?.brokerage_pct as number | null) ?? 2;
        setBrokeragePct(pct);
      })();
    }, 0);
    return () => clearTimeout(timer);
  }, [accountId, supabase]);

  // Load supporting data once the sheet is open
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        let contactsPromise;
        if (accountRole === 'agent' && user?.id) {
          const assignedContactIds = await getAgentAssignedContactIds(
            supabase,
            user.id,
            profile?.id
          );
          const targetContactIds = Array.from(
            new Set([
              ...assignedContactIds,
              ...(deal?.contact_id ? [deal.contact_id] : []),
            ])
          );
          const filter = buildAgentContactFilter(
            user.id,
            profile?.id,
            targetContactIds
          );
          contactsPromise = supabase
            .from('contacts')
            .select('*, lead_details(*)')
            .or(filter)
            .order('name');
        } else {
          contactsPromise = supabase
            .from('contacts')
            .select('*, lead_details(*)')
            .order('name');
        }

        const propertiesQuery = (
          deal?.property_id
            ? supabase
                .from('properties')
                .select('*')
                .or(`listing_status.neq.sold,id.eq.${deal.property_id}`)
            : supabase
                .from('properties')
                .select('*')
                .neq('listing_status', 'sold')
        ).order('title');

        const [c, p, propsRes] = await Promise.all([
          contactsPromise,
          supabase.from('profiles').select('*').order('full_name'),
          propertiesQuery,
        ]);
        if (cancelled) return;
        setContacts((c.data ?? []) as ExtendedContact[]);
        setProfiles((p.data ?? []) as Profile[]);
        setProperties((propsRes.data ?? []) as Property[]);
      })();
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    open,
    supabase,
    accountRole,
    user,
    profile,
    deal?.contact_id,
    deal?.property_id,
  ]);

  // Fetch linked conversation & active channel partner registration for selected contact
  useEffect(() => {
    if (!open || !contactId) {
      const timer = setTimeout(() => {
        setLinkedConversation(null);
      }, 0);
      return () => clearTimeout(timer);
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        const [{ data }, { data: cpReg }] = await Promise.all([
          supabase
            .from('conversations')
            .select('*')
            .eq('contact_id', contactId)
            .order('last_message_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
          supabase
            .from('cp_registrations')
            .select('property_id, partner:channel_partners(name)')
            .eq('contact_id', contactId)
            .eq('status', 'active')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);
        if (cancelled) return;
        setLinkedConversation((data as Conversation | null) ?? null);
        const partnerRel = (
          cpReg as {
            partner?: { name?: string } | Array<{ name?: string }> | null;
            property_id?: string | null;
          } | null
        )?.partner;
        const partnerName = Array.isArray(partnerRel)
          ? partnerRel[0]?.name
          : partnerRel?.name;
        if (partnerName && !channelPartnerNameWatch?.trim()) {
          setValue('channel_partner_name', partnerName, { shouldDirty: false });
        }
        const cpPropId = (cpReg as { property_id?: string | null } | null)
          ?.property_id;
        if (cpPropId && !propertyId && !deal) {
          setValue('property_id', cpPropId, { shouldDirty: false });
        }
      })();
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    open,
    contactId,
    supabase,
    channelPartnerNameWatch,
    propertyId,
    deal,
    setValue,
  ]);

  const selectedContact = contacts.find((c) => c.id === contactId);

  // Parse budget / value for live preview
  const parsedNumericVal = (() => {
    const strVal = rawValue != null ? String(rawValue).trim() : '';
    if (!strVal) return 0;
    const b = parseBudget(strVal);
    if (b !== null && !isNaN(b)) return b;
    const f = parseFloat(strVal);
    return isNaN(f) ? 0 : f;
  })();

  const effectiveCommissionPct = (() => {
    const parsed = rawCommissionPct ? parseFloat(rawCommissionPct) : NaN;
    if (!isNaN(parsed) && parsed > 0) return parsed;
    return brokeragePct;
  })();

  const estimatedBrokerage =
    parsedNumericVal > 0 && effectiveCommissionPct && effectiveCommissionPct > 0
      ? Math.round((parsedNumericVal * effectiveCommissionPct) / 100)
      : null;

  function handleSuccessSaved() {
    onOpenChange(false);
    onSaved();
    void queryClient.invalidateQueries({ queryKey: ['contacts'] });
  }

  async function onFormSubmit(data: DealFormValues) {
    if (isReadOnly) return;
    // Anti-poaching guard: agents can only create/update deals for their assigned leads
    if (
      accountRole === 'agent' &&
      !contacts.some((c) => c.id === data.contact_id)
    ) {
      toast.error(t('toastFailedSave'));
      return;
    }
    setSaving(true);

    const strVal = data.value != null ? String(data.value).trim() : '';
    let numericVal = 0;
    if (strVal) {
      const b = parseBudget(strVal);
      if (b !== null && !isNaN(b)) {
        numericVal = b;
      } else {
        const f = parseFloat(strVal);
        numericVal = isNaN(f) ? 0 : f;
      }
    }

    const strToken =
      data.token_amount != null ? String(data.token_amount).trim() : '';
    let numericToken: number | null = null;
    if (strToken) {
      const bTok = parseBudget(strToken);
      if (bTok !== null && !isNaN(bTok)) {
        numericToken = bTok;
      } else {
        const fTok = parseFloat(strToken);
        numericToken = isNaN(fTok) ? null : fTok;
      }
    }

    const parsedCommPct = data.commission_pct?.trim()
      ? parseFloat(data.commission_pct.trim())
      : NaN;
    const numericCommPct =
      !isNaN(parsedCommPct) && parsedCommPct >= 0 && parsedCommPct <= 100
        ? parsedCommPct
        : !deal && brokeragePct != null && brokeragePct > 0
          ? brokeragePct
          : null;
    const computedCommAmount =
      numericCommPct !== null && numericVal > 0
        ? Math.round((numericVal * numericCommPct) / 100)
        : null;

    const payload = {
      title: data.title.trim(),
      value: numericVal,
      currency: data.currency,
      contact_id: data.contact_id,
      property_id: data.property_id || null,
      pipeline_id: pipelineId,
      stage_id: data.stage_id,
      assigned_to: data.assigned_to || null,
      notes: data.notes?.trim() || null,
      expected_close_date: data.expected_close_date || null,
      token_amount: numericToken,
      commission_pct: numericCommPct,
      commission_amount: computedCommAmount,
      commission_status: data.commission_status ?? 'pending',
      channel_partner_name: data.channel_partner_name?.trim() || null,
    };

    if (deal) {
      const res = await fetch(`/api/deals/${deal.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (body.error === 'DEAL_NOT_YOURS') {
          toast.error(body.message);
        } else {
          toast.error(t('toastFailedSave'));
        }
        setSaving(false);
        return;
      }
    } else {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const userObj = session?.user;
      if (!userObj) {
        toast.error(t('toastNotSignedIn'));
        setSaving(false);
        return;
      }
      if (!accountId) {
        toast.error(t('toastNotLinked'));
        setSaving(false);
        return;
      }
      const { error } = await supabase.from('deals').insert({
        ...payload,
        user_id: userObj.id,
        account_id: accountId,
        status: 'open',
        last_activity_at: new Date().toISOString(),
      });
      if (error) {
        toast.error(t('toastFailedCreate'));
        setSaving(false);
        return;
      }
    }

    setSaving(false);
    toast.success(deal ? t('toastUpdated') : t('toastCreated'));
    handleSuccessSaved();
  }

  async function handleMarkWon() {
    if (!deal) return;
    setStatusAction('won');

    const res = await fetch(`/api/deals/${deal.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'won' }),
      headers: { 'Content-Type': 'application/json' },
    });
    setStatusAction(null);

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      toast.error(
        body.error === 'DEAL_NOT_YOURS' ? body.message : t('toastFailedStatus')
      );
      return;
    }

    handleSuccessSaved();

    toast.success(t('toastMarkedWon'), {
      duration: 6000,
      action: {
        label: t('undo'),
        onClick: () => void handleReopen(deal.id),
      },
    });
  }

  function handleMarkLostClick() {
    setLostModalOpen(true);
  }

  async function handleLostConfirmed(payload: {
    lost_reason_id: string;
    lost_note?: string;
    re_engage_on?: string;
  }) {
    if (!deal) return;
    setLostLoading(true);

    // Ensure re_engage_on is date-only (YYYY-MM-DD) — DB column is DATE type, not TIMESTAMPTZ.
    // datetime-local inputs produce "YYYY-MM-DDTHH:mm" which Postgres rejects.
    const safePayload = {
      ...payload,
      re_engage_on: payload.re_engage_on
        ? payload.re_engage_on.slice(0, 10)
        : undefined,
    };

    const res = await fetch(`/api/deals/${deal.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'lost', ...safePayload }),
      headers: { 'Content-Type': 'application/json' },
    });
    setLostLoading(false);

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      toast.error(
        body.error === 'DEAL_NOT_YOURS' ? body.message : t('toastFailedStatus')
      );
      return;
    }

    setLostModalOpen(false);
    handleSuccessSaved();

    toast.success(t('toastMarkedLost'), {
      duration: 6000,
      action: {
        label: t('undo'),
        onClick: () => void handleReopen(deal.id),
      },
    });
  }

  async function handleReopen(dealId?: string) {
    const id = dealId ?? deal?.id;
    if (!id) return;
    setStatusAction('open');
    const res = await fetch(`/api/deals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'open' }),
      headers: { 'Content-Type': 'application/json' },
    });
    setStatusAction(null);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      toast.error(
        body.error === 'DEAL_NOT_YOURS' ? body.message : t('toastFailedStatus')
      );
      return;
    }
    toast.success(t('toastReopened'));
    handleSuccessSaved();
  }

  async function handleDelete() {
    if (!deal) return;
    setDeleting(true);
    const { error } = await supabase.from('deals').delete().eq('id', deal.id);
    setDeleting(false);
    if (error) {
      toast.error(t('toastFailedDelete'));
      return;
    }
    toast.success(t('toastDeleted'));
    setConfirmDelete(false);
    handleSuccessSaved();
  }

  const isClosed = deal?.status && deal.status !== 'open';

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="bg-popover border-border text-popover-foreground w-full p-0 sm:max-w-lg"
        >
          <form
            onSubmit={handleSubmit(onFormSubmit)}
            className="flex h-full flex-col"
          >
            <SheetHeader className="border-border/50 border-b p-4">
              <SheetTitle className="text-popover-foreground">
                {isReadOnly
                  ? t('viewDeal')
                  : deal
                    ? t('editDeal')
                    : t('newDeal')}
              </SheetTitle>
            </SheetHeader>

            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {isReadOnly && (
                <div className="border-border bg-muted/60 text-muted-foreground flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">
                  <Lock className="size-3.5 shrink-0" />
                  <span>{t('readOnlyBanner')}</span>
                </div>
              )}
              <fieldset
                disabled={isReadOnly}
                className="space-y-4 disabled:opacity-90"
              >
                {/* Status banner for closed deals */}
                {isClosed && (
                  <div
                    className={`rounded-lg border px-3 py-2 text-sm font-medium ${
                      deal?.status === 'won'
                        ? 'border-primary/30 bg-primary/10 text-primary'
                        : 'border-red-500/30 bg-red-500/10 text-red-400'
                    }`}
                  >
                    {deal?.status === 'won' ? (
                      <span className="flex items-center gap-1.5">
                        <Check className="h-4 w-4" />
                        {t('bannerWon')}
                      </span>
                    ) : (
                      <span className="flex flex-col gap-0.5">
                        <span className="flex items-center gap-1.5">
                          <X className="h-4 w-4" />
                          {t('bannerLost')}
                        </span>
                        {deal?.lost_reason?.label && (
                          <span className="text-xs opacity-80">
                            {t('bannerLostReason', {
                              reason: deal.lost_reason.label,
                            })}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                )}

                {/* Title */}
                <div className="grid gap-2">
                  <Label className="text-muted-foreground">{t('title')}</Label>
                  <Input
                    {...register('title')}
                    placeholder={t('titlePlaceholder')}
                    className="border-border bg-muted text-foreground"
                  />
                  {errors.title && (
                    <p className="text-destructive text-[11px]">
                      {errors.title.message}
                    </p>
                  )}
                </div>

                {/* Contact */}
                <div className="grid gap-2">
                  <Label className="text-muted-foreground">
                    {t('contact')}
                  </Label>
                  <select
                    value={contactId ?? ''}
                    onChange={(e) =>
                      setValue('contact_id', e.target.value, {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                    }
                    className="border-border bg-muted text-foreground focus:border-primary focus:ring-primary h-9 w-full rounded-lg border px-2.5 text-sm outline-none focus:ring-1"
                  >
                    <option value="">{t('selectContact')}</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name || c.phone}
                      </option>
                    ))}
                  </select>
                  {errors.contact_id && (
                    <p className="text-destructive text-[11px]">
                      {errors.contact_id.message}
                    </p>
                  )}

                  {/* Selected Contact Card with 1-click actions */}
                  {selectedContact && (
                    <div className="bg-muted/40 border-border/70 mt-1 flex flex-col gap-1.5 rounded-lg border p-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-foreground font-semibold">
                          {selectedContact.name || selectedContact.phone}
                        </span>
                        {selectedContact.phone && (
                          <a
                            href={`tel:${selectedContact.phone}`}
                            className="text-primary inline-flex items-center gap-1 font-mono text-[11px] hover:underline"
                          >
                            <Phone className="size-3" />
                            {selectedContact.phone}
                          </a>
                        )}
                      </div>
                      {selectedContact.lead_details?.location_preference && (
                        <span className="text-muted-foreground text-[11px]">
                          📍 {t('buyerLocation')}:{' '}
                          {selectedContact.lead_details.location_preference}
                        </span>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        {linkedConversation && (
                          <Link
                            href={`/inbox?contactId=${contactId}`}
                            className="bg-primary/10 text-primary hover:bg-primary/20 inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium"
                          >
                            <MessageCircle className="size-3" />
                            {t('linkToConversation')}
                          </Link>
                        )}
                        {onScheduleVisit && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onScheduleVisit(contactId)}
                            className="border-border h-7 gap-1 text-xs"
                          >
                            <CalendarPlus className="text-primary size-3" />
                            {t('scheduleVisitForBuyer')}
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Linked Property */}
                {properties.length > 0 && (
                  <div className="grid gap-2">
                    <Label className="text-muted-foreground">
                      {t('propertyLabel')}
                    </Label>
                    <select
                      value={propertyId ?? ''}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setValue('property_id', nextId, {
                          shouldDirty: true,
                          shouldValidate: true,
                        });
                        const prop = properties.find((p) => p.id === nextId);
                        if (prop) {
                          if (!rawValue || !String(rawValue).trim()) {
                            if (prop.price && prop.price > 0) {
                              setValue('value', String(prop.price), {
                                shouldDirty: true,
                                shouldValidate: true,
                              });
                            }
                          }
                          if (!rawCommissionPct?.trim()) {
                            if (prop.commission_pct != null) {
                              setValue(
                                'commission_pct',
                                String(prop.commission_pct),
                                { shouldDirty: true, shouldValidate: true }
                              );
                            }
                          }
                        }
                      }}
                      className="border-border bg-muted text-foreground focus:border-primary h-9 w-full rounded-lg border px-2.5 text-sm outline-none"
                    >
                      <option value="">{t('selectProperty')}</option>
                      {properties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                          {p.location ? ` (${p.location})` : ''}
                          {p.price ? ` — ${formatINR(p.price)}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Value with Live INR and Brokerage Preview */}
                <div className="space-y-1.5">
                  <div className="grid grid-cols-[1fr_110px] gap-3">
                    <div className="grid gap-2">
                      <Label className="text-muted-foreground">
                        {t('value')}
                      </Label>
                      <div className="relative">
                        <IndianRupee className="text-muted-foreground absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2" />
                        <Input
                          type="text"
                          {...register('value')}
                          placeholder="e.g. 1.5 Cr or 8500000"
                          className="border-border bg-muted text-foreground pl-8 text-sm"
                        />
                      </div>
                    </div>
                    <div className="grid gap-2">
                      <Label className="text-muted-foreground">
                        {t('currency')}
                      </Label>
                      <select
                        value={currencyWatch || defaultCurrency}
                        onChange={(e) =>
                          setValue('currency', e.target.value, {
                            shouldDirty: true,
                            shouldValidate: true,
                          })
                        }
                        className="border-border bg-muted text-foreground focus:border-primary h-9 w-full rounded-lg border px-2.5 text-sm outline-none"
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Live Preview Chips */}
                  {parsedNumericVal > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="bg-primary/10 text-primary inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold">
                        <Sparkles className="size-3" />
                        {t('livePreview')}:{' '}
                        {currency === 'INR'
                          ? formatINR(parsedNumericVal)
                          : formatCurrency(parsedNumericVal, currency)}
                      </span>
                      {estimatedBrokerage !== null && (
                        <span className="rounded-md bg-purple-500/10 px-2 py-0.5 text-xs font-medium text-purple-600 dark:text-purple-400">
                          {t('estBrokerage', {
                            pct: effectiveCommissionPct ?? 2,
                            amount:
                              currency === 'INR'
                                ? formatINR(estimatedBrokerage)
                                : formatCurrency(estimatedBrokerage, currency),
                          })}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Expected Close Date */}
                <div className="grid gap-2">
                  <Label className="text-muted-foreground">
                    {t('expectedCloseDate')}
                  </Label>
                  <DatePicker
                    value={expectedCloseDate || ''}
                    onChange={(next) =>
                      setValue('expected_close_date', next, {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                    }
                    inputClassName="border-border bg-muted text-foreground"
                  />
                </div>

                {/* Stage */}
                <div className="grid gap-2">
                  <Label className="text-muted-foreground">{t('stage')}</Label>
                  <select
                    value={stageId ?? ''}
                    onChange={(e) =>
                      setValue('stage_id', e.target.value, {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                    }
                    className="border-border bg-muted text-foreground focus:border-primary h-9 w-full rounded-lg border px-2.5 text-sm outline-none"
                  >
                    {stages.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  {errors.stage_id && (
                    <p className="text-destructive text-[11px]">
                      {errors.stage_id.message}
                    </p>
                  )}
                </div>

                {/* Assigned To */}
                <div className="grid gap-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-muted-foreground">
                      {t('assignedTo')}
                    </Label>
                    {!isManager && (
                      <span className="text-muted-foreground/80 flex items-center gap-1 text-[11px] font-medium">
                        <Lock className="size-3" />
                        {t('reassignManagerOnly')}
                      </span>
                    )}
                  </div>
                  <select
                    disabled={!isManager}
                    value={assignedToWatch ?? ''}
                    onChange={(e) =>
                      setValue('assigned_to', e.target.value || null, {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                    }
                    className="border-border bg-muted text-foreground focus:border-primary h-9 w-full rounded-lg border px-2.5 text-sm outline-none disabled:cursor-not-allowed disabled:opacity-75"
                  >
                    <option value="">{t('unassigned')}</option>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name || p.email}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Notes */}
                <div className="grid gap-2">
                  <Label className="text-muted-foreground">{t('notes')}</Label>
                  <Textarea
                    {...register('notes')}
                    placeholder={t('notesPlaceholder')}
                    className="border-border bg-muted text-foreground min-h-[90px]"
                  />
                </div>

                {/* Token & Commission Tracking */}
                <div className="border-border/60 bg-muted/20 space-y-3 rounded-lg border p-3">
                  <p className="text-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
                    {t('commissionSection')}
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-1.5">
                      <Label className="text-muted-foreground text-xs">
                        {t('tokenAmountLabel')}
                      </Label>
                      <Input
                        type="text"
                        {...register('token_amount')}
                        placeholder="e.g. 50000"
                        className="border-border bg-muted text-foreground h-8 text-xs"
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label className="text-muted-foreground text-xs">
                        {t('commissionPctLabel')}
                      </Label>
                      <Input
                        type="number"
                        step="0.1"
                        min="0"
                        max="100"
                        {...register('commission_pct')}
                        placeholder={
                          brokeragePct ? String(brokeragePct) : '2.0'
                        }
                        className="border-border bg-muted text-foreground h-8 text-xs"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-1.5">
                      <Label className="text-muted-foreground text-xs">
                        {t('commissionStatusLabel')}
                      </Label>
                      <select
                        value={commissionStatusWatch ?? 'pending'}
                        onChange={(e) =>
                          setValue(
                            'commission_status',
                            e.target.value as
                              'pending' | 'invoiced' | 'received',
                            { shouldDirty: true, shouldValidate: true }
                          )
                        }
                        className="border-border bg-muted text-foreground focus:border-primary h-8 w-full rounded-md border px-2 text-xs outline-none"
                      >
                        <option value="pending">{t('commPending')}</option>
                        <option value="invoiced">{t('commInvoiced')}</option>
                        <option value="received">{t('commReceived')}</option>
                      </select>
                    </div>
                    <div className="grid gap-1.5">
                      <Label className="text-muted-foreground text-xs">
                        {t('channelPartnerLabel')}
                      </Label>
                      <Input
                        type="text"
                        {...register('channel_partner_name')}
                        placeholder={t('channelPartnerPlaceholder')}
                        className="border-border bg-muted text-foreground h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* Status actions — only for existing open deals */}
                {!isReadOnly && deal && deal.status === 'open' && (
                  <div className="border-border bg-muted/50 space-y-2 rounded-lg border p-3">
                    <p className="text-muted-foreground text-xs font-medium tracking-wider uppercase">
                      {t('status')}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        onClick={handleMarkWon}
                        disabled={!!statusAction}
                        className="bg-primary text-primary-foreground hover:bg-primary/90 flex-1 disabled:opacity-50"
                      >
                        {statusAction === 'won' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            <Check className="mr-1 h-4 w-4" />
                            {t('markAsWon')}
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        onClick={handleMarkLostClick}
                        disabled={!!statusAction}
                        className="flex-1 bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        <>
                          <X className="mr-1 h-4 w-4" />
                          {t('markAsLost')}
                        </>
                      </Button>
                    </div>
                  </div>
                )}

                {/* Reopen button — only for closed deals */}
                {!isReadOnly && deal && isClosed && (
                  <div className="border-border bg-muted/50 rounded-lg border p-3">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => handleReopen()}
                      disabled={!!statusAction}
                      className="text-muted-foreground hover:text-foreground w-full"
                    >
                      {statusAction === 'open' ? (
                        <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                      ) : (
                        <RotateCcw className="mr-1 h-4 w-4" />
                      )}
                      {t('reopenDeal')}
                    </Button>
                  </div>
                )}
              </fieldset>
            </div>

            {/* Sheet Footer */}
            <div className="border-border/50 bg-popover/80 border-t p-4">
              {isReadOnly ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  className="border-border text-foreground hover:bg-muted w-full bg-transparent"
                >
                  {t('close')}
                </Button>
              ) : (
                <>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => onOpenChange(false)}
                      className="border-border text-muted-foreground hover:bg-muted flex-1 bg-transparent"
                    >
                      {t('cancel')}
                    </Button>
                    <Button
                      type="submit"
                      disabled={
                        saving || !title?.trim() || !contactId || !stageId
                      }
                      className="bg-primary text-primary-foreground hover:bg-primary/90 flex-1"
                    >
                      {saving
                        ? t('saving')
                        : deal
                          ? t('saveChanges')
                          : t('createDeal')}
                    </Button>
                  </div>

                  {deal &&
                    (confirmDelete ? (
                      <div className="mt-3 flex items-center justify-between gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs">
                        <span className="text-red-300">
                          {t('deletePrompt')}
                        </span>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(false)}
                            disabled={deleting}
                            className="text-muted-foreground hover:bg-muted rounded px-2 py-1"
                          >
                            {t('cancel')}
                          </button>
                          <button
                            type="button"
                            onClick={handleDelete}
                            disabled={deleting}
                            className="rounded bg-red-600 px-2 py-1 font-medium text-white hover:bg-red-700 disabled:opacity-50"
                          >
                            {deleting ? t('deleting') : t('confirm')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="mt-3 flex w-full items-center justify-center gap-1 text-xs text-red-400 hover:text-red-300"
                      >
                        <Trash2 className="h-3 w-3" />
                        {t('deleteDeal')}
                      </button>
                    ))}
                </>
              )}
            </div>
          </form>
        </SheetContent>
      </Sheet>

      {/* Lost reason modal */}
      <LostReasonModal
        open={lostModalOpen}
        onOpenChange={setLostModalOpen}
        onConfirm={handleLostConfirmed}
        loading={lostLoading}
      />
    </>
  );
}
