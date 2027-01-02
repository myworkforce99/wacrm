'use client';

import { useEffect, useState, useMemo } from 'react';
import { toast } from 'sonner';
import {
  Loader2,
  Download,
  MessageCircle,
  Send,
  Calculator,
  Search,
  Sparkles,
  MapPin,
} from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { useBrand } from '@/hooks/use-brand';
import { canManageMembers } from '@/lib/auth/roles';
import {
  getAgentAssignedContactIds,
  buildAgentContactFilter,
} from '@/lib/contacts/agent-scoping';
import {
  generateCostSheetPdf,
  downloadPdfBlob,
  calculateCostSheet,
  type CostSheetProps,
} from '@/lib/pdf';
import { uploadAccountMedia } from '@/lib/storage/upload-media';

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { formatINR } from '@/lib/currency';
import { formatConfiguration } from '@/lib/properties/format-configuration';
import { extractWorkspaceSettings } from '@/lib/workspace/branding';
import { cn } from '@/lib/utils';
import type { Contact, Property, LeadDetail } from '@/types';

interface CostSheetModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contactId?: string;
  propertyId?: string;
}

export function CostSheetModal({
  open,
  onOpenChange,
  contactId: initialContactId,
  propertyId,
}: CostSheetModalProps) {
  const t = useTranslations('CostSheet');
  const { user, profile, account, accountRole, defaultCurrency } = useAuth();
  const brand = useBrand();
  const isManager = accountRole ? canManageMembers(accountRole) : false;

  const [loading, setLoading] = useState(false);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [sendingText, setSendingText] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [sendingPdf, setSendingPdf] = useState(false);
  const [templateContent, setTemplateContent] = useState<string | null>(null);

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [selectedContactId, setSelectedContactId] = useState<
    string | undefined
  >(initialContactId);

  const [contactData, setContactData] = useState<Contact | null>(null);
  const [matchingProperties, setMatchingProperties] = useState<
    (Property & { _matchScore?: number })[]
  >([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<
    string | undefined
  >(propertyId);
  const [propertySearch, setPropertySearch] = useState('');
  const [contactSearch, setContactSearch] = useState('');
  const [agentDetails, setAgentDetails] = useState({ name: '', phone: '' });
  const [agencyName, setAgencyName] = useState(brand.appDefaultAgencyName);
  const [showOverrides, setShowOverrides] = useState(false);
  const [stampDutyInput, setStampDutyInput] = useState('');
  const [gstInput, setGstInput] = useState('');
  const [parkingInput, setParkingInput] = useState('');
  const [floorRiseInput, setFloorRiseInput] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [logQuoteNote, setLogQuoteNote] = useState(true);

  // 1. Fetch contacts if no initialContactId provided
  useEffect(() => {
    if (!open || initialContactId) return;
    let isMounted = true;
    const timer = setTimeout(() => {
      setLoadingContacts(true);
    }, 0);

    async function fetchContacts() {
      try {
        const db = createClient();
        let query = db
          .from('contacts')
          .select('id, name, phone')
          .order('name')
          .limit(100);

        if (!isManager && user?.id) {
          const assignedContactIds = await getAgentAssignedContactIds(
            db,
            user.id,
            profile?.id
          );
          const filter = buildAgentContactFilter(
            user.id,
            profile?.id,
            assignedContactIds
          );
          query = query.or(filter);
        }

        const { data, error } = await query;
        if (isMounted && !error && data) {
          setContacts(data as unknown as Contact[]);
        }
      } catch (err: unknown) {
        console.error(err);
      } finally {
        if (isMounted) setLoadingContacts(false);
      }
    }
    void fetchContacts();
    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [open, initialContactId, isManager, user, profile]);

  // 2. Fetch required data when a contact is selected
  useEffect(() => {
    if (!open) return;
    setPropertySearch('');
    setContactSearch('');
    if (initialContactId) {
      setSelectedContactId(initialContactId);
    } else {
      setSelectedContactId(undefined);
    }
  }, [open, initialContactId]);

  useEffect(() => {
    if (!open || !selectedContactId) return;

    let isMounted = true;
    const timer = setTimeout(() => {
      setLoading(true);
    }, 0);

    async function loadData() {
      try {
        const db = createClient();
        const [accountRes, contactRes, propertiesRes] = await Promise.all([
          fetch('/api/account'),
          db
            .from('contacts')
            .select('*, lead_details(*)')
            .eq('id', selectedContactId)
            .single(),
          (propertyId
            ? db
                .from('properties')
                .select('*')
                .or(`listing_status.neq.sold,id.eq.${propertyId}`)
            : db.from('properties').select('*').neq('listing_status', 'sold')
          )
            .order('created_at', { ascending: false })
            .limit(100),
        ]);

        if (!accountRes.ok || contactRes.error || propertiesRes.error) {
          throw new Error('Failed to load required data');
        }

        const accountData = await accountRes.json();
        const contact = contactRes.data;
        const allProperties: Property[] = (propertiesRes.data ||
          []) as Property[];

        if (!isMounted) return;

        // Fetch agent & agency info
        const resolvedAgency =
          accountData.account?.name || brand.appDefaultAgencyName;
        const agentName =
          profile?.full_name || accountData.account?.name || 'Agent';
        const agentPhone =
          (accountData.account?.phone as string | undefined) ||
          user?.phone ||
          '';
        setAgencyName(resolvedAgency);
        setAgentDetails({ name: agentName, phone: agentPhone });

        const costSheetId = accountData.account?.cost_sheet_template_id;
        if (costSheetId) {
          const qrRes = await fetch('/api/quick-replies');
          const qrData = await qrRes.json();
          if (qrRes.ok && qrData.quick_replies) {
            const match = qrData.quick_replies.find(
              (qr: { id: string; content_text: string | null }) =>
                qr.id === costSheetId
            );
            if (match && match.content_text) {
              setTemplateContent(match.content_text);
            }
          }
        }

        setContactData(contact as unknown as Contact);

        const leadDetails = (contact as { lead_details?: LeadDetail | null })
          ?.lead_details;

        const locPref = (leadDetails?.location_preference || '').toLowerCase();

        const filtered = allProperties.map((p) => ({ ...p, _matchScore: 0 }));
        filtered.forEach((p) => {
          let score = 0;
          if (locPref && (p.location || '').toLowerCase().includes(locPref))
            score += 1;
          if (
            leadDetails?.configuration_preference &&
            p.configuration &&
            leadDetails.configuration_preference.includes(p.configuration)
          ) {
            score += 1;
          }
          if (
            leadDetails?.property_type &&
            p.property_type === leadDetails.property_type
          ) {
            score += 1;
          }
          p._matchScore = score;
        });

        filtered.sort((a, b) => (b._matchScore || 0) - (a._matchScore || 0));
        setMatchingProperties(filtered);

        if (propertyId && filtered.some((p) => p.id === propertyId)) {
          setSelectedPropertyId(propertyId);
        } else if (filtered.length > 0) {
          setSelectedPropertyId(filtered[0].id);
        }
      } catch (err: unknown) {
        console.error(err);
        toast.error('Failed to load cost sheet data');
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    void loadData();

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [
    open,
    selectedContactId,
    propertyId,
    profile,
    user?.phone,
    brand.appDefaultAgencyName,
  ]);

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.name?.toLowerCase().includes(q) || c.phone?.toLowerCase().includes(q)
    );
  }, [contacts, contactSearch]);

  const filteredProperties = useMemo(() => {
    const q = propertySearch.trim().toLowerCase();
    if (!q) return matchingProperties;
    return matchingProperties.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.project_name && p.project_name.toLowerCase().includes(q)) ||
        (p.location && p.location.toLowerCase().includes(q)) ||
        (p.configuration && p.configuration.toLowerCase().includes(q))
    );
  }, [matchingProperties, propertySearch]);

  const selectedProperty = useMemo(() => {
    return matchingProperties.find((p) => p.id === selectedPropertyId);
  }, [matchingProperties, selectedPropertyId]);

  const parsedOverrides = useMemo(() => {
    const num = (v: string) => {
      const t = v.trim();
      if (!t) return undefined;
      const n = Number(t);
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    };
    return {
      stampDutyPercent: num(stampDutyInput),
      gstPercent: num(gstInput),
      parkingCost: num(parkingInput),
      floorRise: num(floorRiseInput),
      discount: num(discountInput),
    };
  }, [stampDutyInput, gstInput, parkingInput, floorRiseInput, discountInput]);

  const costSheetDefaults = useMemo(() => {
    const raw = (account?.settings as Record<string, unknown> | undefined)
      ?.cost_sheet_defaults;
    return raw && typeof raw === 'object'
      ? (raw as import('@/lib/pdf').CostSheetDefaults)
      : null;
  }, [account?.settings]);

  const calculation = useMemo(() => {
    if (!selectedProperty) return null;
    return calculateCostSheet({
      price: selectedProperty.price,
      carpetArea: selectedProperty.carpet_area,
      possessionStatus: selectedProperty.possession_status,
      propertyType: selectedProperty.property_type,
      defaults: costSheetDefaults,
      ...parsedOverrides,
    });
  }, [selectedProperty, parsedOverrides, costSheetDefaults]);

  const filledTemplate = useMemo(() => {
    if (!templateContent) return '';
    const leadDetails = (contactData as { lead_details?: LeadDetail | null })
      ?.lead_details;

    const possessionLabels: Record<string, string> = {
      ready_to_move: 'Ready to Move',
      under_construction: 'Under Construction',
      nearing_possession: 'Nearing Possession',
    };
    const possessionRaw = selectedProperty?.possession_status || '';
    const possessionLabel = possessionLabels[possessionRaw] || possessionRaw;

    const dataMap: Record<string, string> = {
      property_title: selectedProperty?.title || '',
      location: selectedProperty?.location || '',
      price: selectedProperty?.price ? formatINR(selectedProperty.price) : '',
      property_type: selectedProperty?.property_type || '',
      configuration: selectedProperty?.configuration || '',
      bedrooms: selectedProperty?.bedrooms
        ? String(selectedProperty.bedrooms)
        : '',
      rera_id: selectedProperty?.rera_id || '',
      builder_name: selectedProperty?.builder_name || '',
      possession_status: possessionLabel,
      carpet_area: selectedProperty?.carpet_area
        ? String(selectedProperty.carpet_area)
        : '',
      budget_min: leadDetails?.budget_min
        ? formatINR(leadDetails.budget_min)
        : '',
      budget_max: leadDetails?.budget_max
        ? formatINR(leadDetails.budget_max)
        : '',
      agent_name: agentDetails.name,
      agent_phone: agentDetails.phone,
    };

    let template = templateContent;
    // Sanitize any residual advance breakdown or base_rate to simple single price
    template = template
      .replace(
        /📊?\s*\*?Itemized Cost Breakdown[\s\S]*?(?=(\n\s*\n\s*[💰📞]|$))/i,
        ''
      )
      .trim();
    if (template.includes('Base Rate: {{base_rate}}')) {
      template = template.replace(
        'Base Rate: {{base_rate}}',
        'Price: {{price}}'
      );
    }

    return template
      .replace(/\{\{(\w+)\}\}/g, (_, key) => dataMap[key] ?? '')
      .replace(/[ \t]*[–-][ \t]*$/gm, '')
      .replace(/^[ \t]*[–-][ \t]*/gm, '');
  }, [templateContent, selectedProperty, contactData, agentDetails]);

  // Construct PDF props from currently selected property, contact, and agent
  const getPdfProps = (): CostSheetProps | null => {
    if (!selectedProperty) return null;
    const ws = extractWorkspaceSettings(account?.settings);
    return {
      agencyName,
      agencyLogoUrl: ws.logo_url || undefined,
      agencyAddress: ws.business_address || undefined,
      agencyReraNo: ws.rera_registration_no,
      currency: defaultCurrency,
      timezone: ws.timezone,
      agentName: agentDetails.name,
      agentPhone: agentDetails.phone || user?.phone || undefined,
      clientName: contactData?.name || undefined,
      clientPhone: contactData?.phone || undefined,
      propertyTitle: selectedProperty.title,
      propertyType: selectedProperty.property_type,
      projectName: selectedProperty.project_name,
      builderName: selectedProperty.builder_name,
      location: selectedProperty.location,
      configuration: selectedProperty.configuration,
      bedrooms: selectedProperty.bedrooms,
      carpetArea: selectedProperty.carpet_area,
      facing: selectedProperty.facing,
      possessionStatus: selectedProperty.possession_status,
      possessionDate: selectedProperty.possession_date,
      reraId: selectedProperty.rera_id,
      basePrice: selectedProperty.price,
      defaults: costSheetDefaults,
      bankPartners: costSheetDefaults?.bank_partners ?? undefined,
      ...parsedOverrides,
      poweredByName: brand.appName,
    };
  };

  const handleDownloadPdf = async () => {
    const props = getPdfProps();
    if (!props) return;
    setGeneratingPdf(true);
    try {
      const blob = await generateCostSheetPdf(props);
      const cleanTitle = (props.propertyTitle || 'Property')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 30);
      const filename = `Cost_Sheet_${cleanTitle}.pdf`;
      downloadPdfBlob(blob, filename);
      toast.success(t('pdfDownloaded'));
    } catch (err: unknown) {
      console.error(err);
      toast.error('Failed to generate Cost Sheet PDF');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const saveQuoteNoteIfEnabled = async () => {
    if (
      !logQuoteNote ||
      !selectedContactId ||
      !selectedProperty ||
      !calculation
    )
      return;
    if (!account?.id || !user?.id) return;
    try {
      const db = createClient();
      const noteText = `[Cost Sheet Quote] ${selectedProperty.title} — All-inclusive: ${formatINR(calculation.totalAllInclusive)} (GST ${calculation.gstPercent}%, Stamp Duty ${calculation.stampDutyPercent}%)`;
      await db.from('contact_notes').insert({
        account_id: account.id,
        contact_id: selectedContactId,
        user_id: user.id,
        note_text: noteText,
      });
    } catch {
      // non-fatal note audit
    }
  };

  const handleSendPdfWhatsApp = async () => {
    const props = getPdfProps();
    if (!props || !selectedContactId) return;
    setSendingPdf(true);
    try {
      const blob = await generateCostSheetPdf(props);
      const cleanTitle = (props.propertyTitle || 'Property')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 30);
      const filename = `Cost_Sheet_${cleanTitle}.pdf`;
      const pdfFile = new File([blob], filename, { type: 'application/pdf' });

      // Upload to chat-media bucket via uploadAccountMedia
      const { publicUrl } = await uploadAccountMedia('chat-media', pdfFile);

      // Call /api/whatsapp/send with message_type: 'document'
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: selectedContactId,
          message_type: 'document',
          media_url: publicUrl,
          filename,
          content_text: `Cost Sheet for ${props.propertyTitle} (${props.location || 'Listing'})`,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to dispatch PDF via WhatsApp');
      }

      await saveQuoteNoteIfEnabled();
      toast.success(t('pdfSentSuccess'));
      onOpenChange(false);
    } catch (err: unknown) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : t('pdfSendFailed'));
    } finally {
      setSendingPdf(false);
    }
  };

  const handleSendText = async () => {
    if (!templateContent || !selectedContactId) return;
    setSendingText(true);
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: selectedContactId,
          message_type: 'text',
          content_text: filledTemplate,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to send WhatsApp message');
      }

      await saveQuoteNoteIfEnabled();
      toast.success(t('textSentSuccess'));
      onOpenChange(false);
    } catch (err: unknown) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : t('textSendFailed'));
    } finally {
      setSendingText(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="bg-popover border-border flex max-h-dvh w-full max-w-full flex-col overflow-hidden p-0 sm:max-w-lg"
      >
        <SheetHeader className="border-border/50 shrink-0 border-b px-5 pt-5 pb-4">
          <SheetTitle className="flex items-center gap-2">
            <Calculator className="text-primary size-5" />
            {t('title')}
          </SheetTitle>
          <SheetDescription>{t('description')}</SheetDescription>
        </SheetHeader>

        {!initialContactId && !selectedContactId ? (
          <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
            <Label className="text-xs font-semibold">
              {t('selectContact')}
            </Label>
            <div className="relative">
              <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
              <Input
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                placeholder={t('selectContactPlaceholder')}
                className="h-9 pl-8 text-xs"
              />
            </div>
            {loadingContacts ? (
              <div className="flex h-24 items-center justify-center">
                <Loader2 className="text-muted-foreground h-4 w-4 animate-spin" />
              </div>
            ) : filteredContacts.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-xs">
                {t('noContactsFound')}
              </p>
            ) : (
              <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                {filteredContacts.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedContactId(c.id)}
                    className="border-border bg-card/60 hover:border-primary/50 hover:bg-muted/60 flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors"
                  >
                    <span className="text-foreground truncate font-medium">
                      {c.name || c.phone}
                    </span>
                    {c.name && c.phone && (
                      <span className="text-muted-foreground ml-2 shrink-0 font-mono text-[11px]">
                        {c.phone}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : loading ? (
          <div className="flex flex-1 items-center justify-center">
            <Loader2 className="text-muted-foreground h-6 w-6 animate-spin" />
          </div>
        ) : (
          <>
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {!initialContactId && contactData && (
                <div className="border-border/70 bg-muted/30 flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
                  <span className="truncate font-medium">
                    {contactData.name || contactData.phone}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedContactId(undefined)}
                    className="text-primary shrink-0 text-xs font-medium hover:underline"
                  >
                    {t('changeContact')}
                  </button>
                </div>
              )}

              {/* Property Selector */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">
                    {t('selectProperty')}
                  </Label>
                  <span className="text-muted-foreground text-[11px]">
                    {filteredProperties.length} / {matchingProperties.length}
                  </span>
                </div>

                {matchingProperties.length > 3 && (
                  <div className="relative">
                    <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
                    <Input
                      value={propertySearch}
                      onChange={(e) => setPropertySearch(e.target.value)}
                      placeholder={t('searchPropertyPlaceholder')}
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                )}

                {filteredProperties.length > 0 ? (
                  <RadioGroup
                    value={selectedPropertyId}
                    onValueChange={setSelectedPropertyId}
                    className="max-h-56 space-y-2 overflow-y-auto pr-1"
                  >
                    {filteredProperties.map((p) => {
                      const cfg = formatConfiguration(
                        p.configuration,
                        p.bedrooms
                      );
                      const isSelected = selectedPropertyId === p.id;
                      return (
                        <div
                          key={p.id}
                          className={cn(
                            'flex items-start space-x-3 rounded-lg border p-2.5 transition-colors',
                            isSelected
                              ? 'border-primary bg-primary/5'
                              : 'border-border bg-card/60 hover:bg-muted/50'
                          )}
                        >
                          <RadioGroupItem
                            value={p.id}
                            id={`prop-${p.id}`}
                            className="mt-0.5 shrink-0"
                          />
                          <Label
                            htmlFor={`prop-${p.id}`}
                            className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-foreground truncate text-xs font-semibold">
                                {p.title}
                              </span>
                              {(p._matchScore ?? 0) > 0 && (
                                <Badge
                                  variant="secondary"
                                  className="shrink-0 gap-1 px-1.5 py-0 text-[10px]"
                                >
                                  <Sparkles className="size-2.5" />
                                  {t('bestMatch')}
                                </Badge>
                              )}
                            </div>
                            <div className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-[11px]">
                              {cfg && (
                                <span className="text-foreground font-medium">
                                  {cfg}
                                </span>
                              )}
                              {p.location && (
                                <span className="inline-flex items-center gap-0.5 truncate">
                                  <MapPin className="size-3 shrink-0" />
                                  <span className="max-w-[180px] truncate">
                                    {p.location}
                                  </span>
                                </span>
                              )}
                            </div>
                            <span className="text-primary text-xs font-semibold">
                              {p.price
                                ? formatINR(p.price)
                                : t('priceOnRequest')}
                            </span>
                          </Label>
                        </div>
                      );
                    })}
                  </RadioGroup>
                ) : (
                  <p className="text-muted-foreground rounded-lg border border-dashed py-4 text-center text-xs">
                    {t('noPropertiesFound')}
                  </p>
                )}
              </div>

              {/* Itemized Cost Breakdown Card */}
              {calculation && (
                <div className="border-border bg-card space-y-2 rounded-lg border p-3.5 text-xs shadow-xs">
                  <div className="border-border flex items-center justify-between border-b pb-2">
                    <span className="text-foreground font-semibold">
                      {t('itemizedEstimate')}
                    </span>
                    <span className="text-primary text-sm font-bold">
                      {formatINR(calculation.totalAllInclusive)}
                    </span>
                  </div>
                  <div className="space-y-1.5 pt-1">
                    <div className="text-muted-foreground flex justify-between">
                      <span>{t('agreementValue')}</span>
                      <span className="text-foreground font-medium">
                        {formatINR(calculation.agreementValue)}
                      </span>
                    </div>
                    <div className="text-muted-foreground flex justify-between">
                      <span>{t('parking')}</span>
                      <span className="text-foreground font-medium">
                        {formatINR(calculation.parkingCost)}
                      </span>
                    </div>
                    {calculation.floorRiseAmount > 0 && (
                      <div className="text-muted-foreground flex justify-between">
                        <span>{t('floorRise')}</span>
                        <span className="text-foreground font-medium">
                          {formatINR(calculation.floorRiseAmount)}
                        </span>
                      </div>
                    )}
                    {calculation.discountAmount &&
                    calculation.discountAmount > 0 ? (
                      <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                        <span>{t('discount')}</span>
                        <span className="font-medium">
                          -{formatINR(calculation.discountAmount)}
                        </span>
                      </div>
                    ) : null}
                    <div className="text-muted-foreground flex justify-between">
                      <span>
                        {t('gst')} ({calculation.gstPercent}%)
                      </span>
                      <span className="text-foreground font-medium">
                        {formatINR(calculation.gstAmount)}
                      </span>
                    </div>
                    <div className="text-muted-foreground flex justify-between">
                      <span>
                        {t('stampDuty')} ({calculation.stampDutyPercent}%)
                      </span>
                      <span className="text-foreground font-medium">
                        {formatINR(calculation.stampDutyAmount)}
                      </span>
                    </div>
                    <div className="text-muted-foreground flex justify-between">
                      <span>{t('registration')}</span>
                      <span className="text-foreground font-medium">
                        {formatINR(calculation.registrationFee)}
                      </span>
                    </div>
                    <div className="border-border/60 text-foreground flex justify-between border-t pt-1.5 font-semibold">
                      <span>{t('totalEstimate')}</span>
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {formatINR(calculation.totalAllInclusive)}
                      </span>
                    </div>
                  </div>

                  {/* Collapsible Overrides & Quote Audit Toggle */}
                  <div className="border-border/60 border-t pt-2">
                    <button
                      type="button"
                      onClick={() => setShowOverrides((v) => !v)}
                      className="text-primary text-[11px] font-medium hover:underline"
                    >
                      {showOverrides
                        ? t('hideOverrides')
                        : t('customizeCharges')}
                    </button>
                    {showOverrides && (
                      <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                        <div className="space-y-1">
                          <Label className="text-[10px]">
                            {t('stampDutyPctInput')}
                          </Label>
                          <Input
                            type="number"
                            step="0.5"
                            min="0"
                            value={stampDutyInput}
                            onChange={(e) => setStampDutyInput(e.target.value)}
                            placeholder="6"
                            className="h-7 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">
                            {t('gstPctInput')}
                          </Label>
                          <Input
                            type="number"
                            step="0.5"
                            min="0"
                            value={gstInput}
                            onChange={(e) => setGstInput(e.target.value)}
                            placeholder={
                              selectedProperty?.possession_status ===
                              'ready_to_move'
                                ? '0'
                                : '5'
                            }
                            className="h-7 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">
                            {t('parkingInput')}
                          </Label>
                          <Input
                            type="number"
                            step="50000"
                            min="0"
                            value={parkingInput}
                            onChange={(e) => setParkingInput(e.target.value)}
                            placeholder="400000"
                            className="h-7 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">
                            {t('floorRiseInput')}
                          </Label>
                          <Input
                            type="number"
                            step="25000"
                            min="0"
                            value={floorRiseInput}
                            onChange={(e) => setFloorRiseInput(e.target.value)}
                            placeholder="0"
                            className="h-7 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">
                            {t('discountInput')}
                          </Label>
                          <Input
                            type="number"
                            step="25000"
                            min="0"
                            value={discountInput}
                            onChange={(e) => setDiscountInput(e.target.value)}
                            placeholder="0"
                            className="h-7 text-xs"
                          />
                        </div>
                      </div>
                    )}
                    {selectedContactId && (
                      <label className="text-muted-foreground mt-2 flex cursor-pointer items-center gap-1.5 text-[11px]">
                        <input
                          type="checkbox"
                          checked={logQuoteNote}
                          onChange={(e) => setLogQuoteNote(e.target.checked)}
                          className="accent-primary rounded"
                        />
                        {t('logQuoteToNotes')}
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* Text Message Preview (if template configured) */}
              {templateContent ? (
                <div className="space-y-2">
                  <Label className="text-xs">{t('previewMessage')}</Label>
                  <div className="bg-muted/70 max-h-36 overflow-y-auto rounded-md p-3">
                    <pre className="text-foreground font-mono text-xs whitespace-pre-wrap">
                      {filledTemplate}
                    </pre>
                  </div>
                </div>
              ) : (
                <div className="text-muted-foreground rounded-lg border border-dashed p-3 text-center text-xs">
                  <p>{t('noTemplateConfigured')}</p>
                  <p className="mt-1">
                    <Link
                      href="/settings?tab=cost-sheet"
                      className="text-primary hover:underline"
                      onClick={() => onOpenChange(false)}
                    >
                      {t('setUpInSettings')}
                    </Link>
                  </p>
                </div>
              )}
            </div>

            {/* Sticky Action Footer */}
            <SheetFooter className="border-border/50 bg-popover shrink-0 border-t px-5 py-4">
              <div className="w-full space-y-2">
                <Button
                  type="button"
                  className="w-full gap-2 bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700"
                  onClick={handleSendPdfWhatsApp}
                  disabled={
                    sendingPdf ||
                    generatingPdf ||
                    !selectedProperty ||
                    !selectedContactId
                  }
                >
                  {sendingPdf ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <MessageCircle className="size-4" />
                  )}
                  {t('sendPdfWhatsApp')}
                </Button>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="gap-1.5 text-xs"
                    onClick={handleDownloadPdf}
                    disabled={generatingPdf || sendingPdf || !selectedProperty}
                  >
                    {generatingPdf ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Download className="size-3.5" />
                    )}
                    {t('downloadPdf')}
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    className="gap-1.5 text-xs"
                    onClick={handleSendText}
                    disabled={
                      sendingText ||
                      !templateContent ||
                      !selectedContactId ||
                      matchingProperties.length === 0
                    }
                  >
                    {sendingText ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Send className="size-3.5" />
                    )}
                    {t('sendViaWhatsApp')}
                  </Button>
                </div>
              </div>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
