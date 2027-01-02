'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import {
  Building2,
  Check,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  MapPin,
  MessageCircle,
  Search,
  Send,
  Sparkles,
  AlertCircle,
  Link2,
  Eye,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { useBrand } from '@/hooks/use-brand';
import { formatINR } from '@/lib/currency';
import { formatConfiguration } from '@/lib/properties/format-configuration';
import { formatPropertyShareMessage } from '@/lib/properties/format-share-message';
import { extractWorkspaceSettings } from '@/lib/workspace/branding';
import { generatePropertyBrochurePdf, downloadPdfBlob } from '@/lib/pdf';
import { uploadAccountMedia } from '@/lib/storage/upload-media';
import type { SendMediaPayload } from './message-composer';
import type { Contact, LeadDetail, Property, PropertyMediaItem } from '@/types';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface InboxPropertyShareSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contact: Contact | null;
  sessionExpired?: boolean;
  /** Optional hook to insert formatted details into the inbox composer. */
  onInsertText?: (text: string) => void;
  /** Optional hook to send text optimistically via MessageThread. */
  onSendText?: (text: string) => void;
  /** Optional hook to send media optimistically via MessageThread. */
  onSendMedia?: (payload: SendMediaPayload) => void;
}

export function InboxPropertyShareSheet({
  open,
  onOpenChange,
  contact,
  sessionExpired = false,
  onInsertText,
  onSendText,
  onSendMedia,
}: InboxPropertyShareSheetProps) {
  const t = useTranslations('Inbox.propertyShare');
  const { user, profile, account, accountId, defaultCurrency } = useAuth();
  const brand = useBrand();

  const [loading, setLoading] = useState(false);
  const [properties, setProperties] = useState<
    (Property & { _matchScore: number })[]
  >([]);
  const [search, setSearch] = useState('');
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [sendingPdf, setSendingPdf] = useState(false);
  const [sendingText, setSendingText] = useState(false);
  const [sendingMediaPath, setSendingMediaPath] = useState<string | null>(null);
  const [sendingTrackable, setSendingTrackable] = useState(false);
  const [trackableMap, setTrackableMap] = useState<
    Record<string, { view_count: number; total_seconds: number; url: string }>
  >({});

  useEffect(() => {
    if (!open || !contact?.id) return;
    let cancelled = false;
    fetch(
      `/api/properties/share-links?contact_id=${encodeURIComponent(contact.id)}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !Array.isArray(data?.links)) return;
        const map: Record<
          string,
          { view_count: number; total_seconds: number; url: string }
        > = {};
        for (const l of data.links) {
          if (l.property_id) {
            map[l.property_id as string] = {
              view_count: (l.view_count as number) ?? 0,
              total_seconds: (l.total_seconds as number) ?? 0,
              url: l.url as string,
            };
          }
        }
        setTrackableMap(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, contact?.id]);

  useEffect(() => {
    if (!open || !accountId) return;
    let cancelled = false;
    setLoading(true);

    async function load() {
      try {
        const db = createClient();
        const [propsRes, leadRes] = await Promise.all([
          db
            .from('properties')
            .select('*')
            .eq('account_id', accountId)
            .neq('listing_status', 'sold')
            .order('created_at', { ascending: false })
            .limit(100),
          contact?.id
            ? db
                .from('lead_details')
                .select('*')
                .eq('contact_id', contact.id)
                .maybeSingle()
            : Promise.resolve({ data: null }),
        ]);

        if (cancelled) return;
        if (propsRes.error) throw propsRes.error;

        const leadDetails = (leadRes.data as LeadDetail | null) ?? null;
        const locPref = (leadDetails?.location_preference || '').toLowerCase();

        const scored = ((propsRes.data ?? []) as Property[]).map((p) => {
          let score = 0;
          if (locPref && (p.location || '').toLowerCase().includes(locPref)) {
            score += 1;
          }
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
          return { ...p, _matchScore: score };
        });

        scored.sort((a, b) => b._matchScore - a._matchScore);
        setProperties(scored);
        if (scored.length > 0) {
          setSelectedPropertyId((prev) =>
            prev && scored.some((p) => p.id === prev) ? prev : scored[0].id
          );
        }
      } catch (err) {
        console.error('[InboxPropertyShareSheet] load failed:', err);
        toast.error(t('loadFailed'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [open, accountId, contact?.id, t]);

  const filteredProperties = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return properties;
    return properties.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.project_name && p.project_name.toLowerCase().includes(q)) ||
        (p.location && p.location.toLowerCase().includes(q)) ||
        (p.configuration && p.configuration.toLowerCase().includes(q))
    );
  }, [properties, search]);

  const selectedProperty = useMemo(
    () =>
      properties.find((p) => p.id === selectedPropertyId) ??
      filteredProperties[0] ??
      null,
    [properties, filteredProperties, selectedPropertyId]
  );

  const formattedMessage = useMemo(
    () =>
      selectedProperty ? formatPropertyShareMessage(selectedProperty) : '',
    [selectedProperty]
  );

  const buildBrochurePdf = async (property: Property) => {
    const ws = extractWorkspaceSettings(account?.settings);
    return generatePropertyBrochurePdf({
      agencyName:
        account?.name ||
        (profile?.full_name
          ? `${profile.full_name}'s Agency`
          : brand.appDefaultAgencyName),
      poweredByName: brand.appName,
      agencyAddress: ws.business_address || undefined,
      agencyLogoUrl: ws.logo_url || undefined,
      agencyReraNo: ws.rera_registration_no,
      currency: defaultCurrency,
      timezone: ws.timezone,
      agentName: profile?.full_name || 'Property Advisor',
      agentPhone: user?.phone || '',
      propertyTitle: property.title,
      projectName: property.project_name,
      builderName: property.builder_name,
      location: property.location,
      price: property.price,
      configuration: property.configuration,
      bedrooms: property.bedrooms,
      carpetArea: property.carpet_area,
      facing: property.facing,
      possessionStatus: property.possession_status,
      possessionDate: property.possession_date,
      reraId: property.rera_id,
      tags: property.tags,
    });
  };

  const handleCopy = async () => {
    if (!formattedMessage) return;
    try {
      await navigator.clipboard.writeText(formattedMessage);
      setCopied(true);
      toast.success(t('copied'));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t('copyFailed'));
    }
  };

  const handleDownloadPdf = async () => {
    if (!selectedProperty) return;
    setGeneratingPdf(true);
    try {
      const blob = await buildBrochurePdf(selectedProperty);
      const cleanTitle = (selectedProperty.title || 'Property')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 30);
      downloadPdfBlob(blob, `Brochure_${cleanTitle}.pdf`);
      toast.success(t('pdfDownloaded'));
    } catch (err) {
      console.error(err);
      toast.error(t('pdfFailed'));
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleSendTrackableLink = async () => {
    if (!selectedProperty) return;
    setSendingTrackable(true);
    try {
      const res = await fetch('/api/properties/share-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          property_id: selectedProperty.id,
          contact_id: contact?.id ?? null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        throw new Error(data.error || t('sendFailed'));
      }
      const shareUrl = data.url as string;
      const msg = `${selectedProperty.title}${selectedProperty.location ? ` (${selectedProperty.location})` : ''}\n${t('trackableMessagePrefix')}\n${shareUrl}`;

      if (sessionExpired) {
        await navigator.clipboard?.writeText(shareUrl).catch(() => {});
        toast.info(t('trackableCopied'));
        return;
      }

      if (onSendText) {
        onSendText(msg);
        toast.success(t('trackableSent'));
        onOpenChange(false);
        return;
      }

      if (!contact?.id) return;
      const sendRes = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: contact.id,
          message_type: 'text',
          content_text: msg,
        }),
      });
      if (!sendRes.ok) {
        const errData = await sendRes.json().catch(() => ({}));
        throw new Error(errData.error || t('sendFailed'));
      }
      toast.success(t('trackableSent'));
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('sendFailed'));
    } finally {
      setSendingTrackable(false);
    }
  };

  const handleSendTextDirect = async () => {
    if (!selectedProperty || !formattedMessage || sessionExpired) return;
    if (onSendText) {
      onSendText(formattedMessage);
      toast.success(t('textSent'));
      onOpenChange(false);
      return;
    }
    if (!contact?.id) return;
    setSendingText(true);
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: contact.id,
          message_type: 'text',
          content_text: formattedMessage,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t('sendFailed'));
      }
      toast.success(t('textSent'));
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('sendFailed'));
    } finally {
      setSendingText(false);
    }
  };

  const handleSendBrochurePdf = async () => {
    if (!selectedProperty || sessionExpired) return;
    setSendingPdf(true);
    try {
      const blob = await buildBrochurePdf(selectedProperty);
      const cleanTitle = (selectedProperty.title || 'Property')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 30);
      const filename = `Brochure_${cleanTitle}.pdf`;
      const pdfFile = new File([blob], filename, { type: 'application/pdf' });
      const { publicUrl, path } = await uploadAccountMedia(
        'chat-media',
        pdfFile
      );
      const caption = `Brochure for ${selectedProperty.title}${selectedProperty.location ? ` (${selectedProperty.location})` : ''}`;

      if (onSendMedia) {
        onSendMedia({
          kind: 'document',
          mediaUrl: publicUrl,
          path,
          filename,
          caption,
        });
        toast.success(t('pdfSent'));
        onOpenChange(false);
        return;
      }

      if (!contact?.id) return;
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: contact.id,
          message_type: 'document',
          media_url: publicUrl,
          filename,
          content_text: caption,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t('sendFailed'));
      }
      toast.success(t('pdfSent'));
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('sendFailed'));
    } finally {
      setSendingPdf(false);
    }
  };

  const handleSendAttachedMedia = async (
    item: PropertyMediaItem,
    kind: 'image' | 'document'
  ) => {
    if (!selectedProperty || sessionExpired) return;
    const caption =
      kind === 'image'
        ? `${selectedProperty.title}${selectedProperty.location ? ` — ${selectedProperty.location}` : ''}`
        : item.name;

    if (onSendMedia) {
      onSendMedia({
        kind,
        mediaUrl: item.url,
        // Empty path prevents MessageThread from attempting to GC a shared property asset
        path: '',
        filename: kind === 'document' ? item.name : undefined,
        caption,
      });
      toast.success(t('mediaSent', { name: item.name }));
      return;
    }

    if (!contact?.id) return;
    setSendingMediaPath(item.path);
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: contact.id,
          message_type: kind,
          media_url: item.url,
          filename: kind === 'document' ? item.name : undefined,
          content_text: caption,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t('sendFailed'));
      }
      toast.success(t('mediaSent', { name: item.name }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('sendFailed'));
    } finally {
      setSendingMediaPath(null);
    }
  };

  const attachedImages = selectedProperty?.images ?? [];
  const attachedDocs = selectedProperty?.documents ?? [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="bg-popover border-border flex max-h-dvh w-full max-w-full flex-col overflow-hidden p-0 sm:max-w-lg"
      >
        <SheetHeader className="border-border/50 shrink-0 border-b px-5 pt-5 pb-4">
          <SheetTitle className="flex items-center gap-2 text-base font-semibold">
            <Building2 className="text-primary size-5" />
            {t('title')}
          </SheetTitle>
          <SheetDescription className="text-xs">
            {t('description')}
          </SheetDescription>
        </SheetHeader>

        {loading ? (
          <div className="flex flex-1 items-center justify-center">
            <Loader2 className="text-primary size-6 animate-spin" />
          </div>
        ) : (
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {sessionExpired && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-600 dark:text-amber-300">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{t('sessionExpiredWarning')}</span>
              </div>
            )}

            {/* Search & Property Selector */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">
                  {t('selectProperty')}
                </Label>
                <span className="text-muted-foreground text-[11px]">
                  {t('propertyCount', { count: filteredProperties.length })}
                </span>
              </div>

              <div className="relative">
                <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('searchPlaceholder')}
                  className="h-8 pl-8 text-xs"
                />
              </div>

              {filteredProperties.length === 0 ? (
                <p className="text-muted-foreground rounded-lg border border-dashed py-6 text-center text-xs">
                  {t('noProperties')}
                </p>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {filteredProperties.map((p) => {
                    const isSelected = selectedProperty?.id === p.id;
                    const cfg = formatConfiguration(
                      p.configuration,
                      p.bedrooms
                    );
                    const imgCount = p.images?.length ?? 0;
                    const docCount = p.documents?.length ?? 0;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPropertyId(p.id)}
                        className={cn(
                          'flex w-full items-start gap-3 rounded-lg border p-2.5 text-left transition-colors',
                          isSelected
                            ? 'border-primary bg-primary/5'
                            : 'border-border bg-card/60 hover:bg-muted/60'
                        )}
                      >
                        <div className="bg-muted flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md border">
                          {p.images && p.images.length > 0 ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={p.images[0].url}
                              alt={p.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Building2 className="text-muted-foreground size-5" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-foreground truncate text-xs font-semibold">
                              {p.title}
                            </p>
                            {isSelected && (
                              <Check className="text-primary size-3.5 shrink-0" />
                            )}
                          </div>
                          <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                            {cfg && (
                              <span className="text-primary font-medium">
                                {cfg}
                              </span>
                            )}
                            {p.location && (
                              <span className="inline-flex items-center gap-0.5 truncate">
                                <MapPin className="size-3 shrink-0" />
                                <span className="max-w-[140px] truncate">
                                  {p.location}
                                </span>
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <span className="text-foreground text-xs font-semibold">
                              {p.price
                                ? formatINR(p.price)
                                : t('priceOnRequest')}
                            </span>
                            {p._matchScore > 0 && (
                              <Badge
                                variant="secondary"
                                className="gap-1 px-1.5 py-0 text-[10px]"
                              >
                                <Sparkles className="size-2.5" />
                                {t('recommended')}
                              </Badge>
                            )}
                            {imgCount > 0 && (
                              <span className="text-muted-foreground inline-flex items-center gap-0.5 text-[10px]">
                                <ImageIcon className="size-2.5" />
                                {imgCount}
                              </span>
                            )}
                            {docCount > 0 && (
                              <span className="text-muted-foreground inline-flex items-center gap-0.5 text-[10px]">
                                <FileText className="size-2.5" />
                                {docCount} PDF
                              </span>
                            )}
                            {trackableMap[p.id] && (
                              <span className="text-primary inline-flex items-center gap-0.5 text-[10px] font-medium">
                                <Eye className="size-2.5" />
                                {trackableMap[p.id].view_count}x
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Attached Property Photos & PDFs */}
            {selectedProperty &&
              (attachedImages.length > 0 || attachedDocs.length > 0) && (
                <div className="border-border space-y-2 border-t pt-3">
                  <Label className="text-xs font-semibold">
                    {t('attachedMedia')}
                  </Label>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                    {attachedImages.map((img) => (
                      <div
                        key={img.path}
                        className="border-border bg-muted/30 flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={img.url}
                            alt={img.name}
                            className="size-7 shrink-0 rounded object-cover"
                          />
                          <span className="truncate">{img.name}</span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={
                            sessionExpired || sendingMediaPath === img.path
                          }
                          onClick={() => handleSendAttachedMedia(img, 'image')}
                          className="h-7 gap-1 px-2 text-[11px]"
                        >
                          {sendingMediaPath === img.path ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <Send className="size-3" />
                          )}
                          {t('sendPhoto')}
                        </Button>
                      </div>
                    ))}
                    {attachedDocs.map((doc) => (
                      <div
                        key={doc.path}
                        className="border-border bg-muted/30 flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <FileText className="text-primary size-4 shrink-0" />
                          <span className="truncate">{doc.name}</span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={
                            sessionExpired || sendingMediaPath === doc.path
                          }
                          onClick={() =>
                            handleSendAttachedMedia(doc, 'document')
                          }
                          className="h-7 gap-1 px-2 text-[11px]"
                        >
                          {sendingMediaPath === doc.path ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <Send className="size-3" />
                          )}
                          {t('sendDocument')}
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            {/* Message Preview */}
            {selectedProperty && (
              <div className="space-y-2 border-t pt-3">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">
                    {t('messagePreview')}
                  </Label>
                  <div className="flex items-center gap-1">
                    {onInsertText && !sessionExpired && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          onInsertText(formattedMessage);
                          onOpenChange(false);
                        }}
                        className="h-7 px-2 text-xs"
                      >
                        {t('insertIntoComposer')}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleCopy}
                      className="h-7 gap-1 px-2 text-xs"
                    >
                      {copied ? (
                        <Check className="size-3 text-emerald-500" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                      {copied ? t('copied') : t('copy')}
                    </Button>
                  </div>
                </div>
                <div className="border-border bg-muted/40 max-h-36 overflow-y-auto rounded-lg border p-3">
                  <pre className="text-foreground font-mono text-xs whitespace-pre-wrap">
                    {formattedMessage}
                  </pre>
                </div>
              </div>
            )}
          </div>
        )}

        <SheetFooter className="border-border/50 bg-popover shrink-0 border-t px-5 py-4">
          <div className="w-full space-y-2">
            <Button
              type="button"
              className="bg-primary text-primary-foreground hover:bg-primary/90 w-full gap-2 text-xs font-semibold"
              disabled={!selectedProperty || sendingTrackable || sendingPdf}
              onClick={handleSendTrackableLink}
            >
              {sendingTrackable ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Link2 className="size-4" />
              )}
              {sessionExpired ? t('copyTrackableLink') : t('sendTrackableLink')}
            </Button>

            <Button
              type="button"
              className="w-full gap-2 bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700"
              disabled={
                !selectedProperty || sessionExpired || sendingPdf || sendingText
              }
              onClick={handleSendBrochurePdf}
            >
              {sendingPdf ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <MessageCircle className="size-4" />
              )}
              {t('sendBrochurePdf')}
            </Button>

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                className="gap-1.5 text-xs"
                disabled={!selectedProperty || generatingPdf || sendingPdf}
                onClick={handleDownloadPdf}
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
                disabled={
                  !selectedProperty ||
                  sessionExpired ||
                  sendingText ||
                  sendingPdf
                }
                onClick={handleSendTextDirect}
              >
                {sendingText ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Send className="size-3.5" />
                )}
                {t('sendDetails')}
              </Button>
            </div>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
