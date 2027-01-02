'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { useBrand } from '@/hooks/use-brand';
import { canManageMembers } from '@/lib/auth/roles';
import {
  getAgentAssignedContactIds,
  buildAgentContactFilter,
} from '@/lib/contacts/agent-scoping';
import type { Property, Contact, PropertyMediaItem } from '@/types';
import { formatPropertyShareMessage } from '@/lib/properties/format-share-message';
import { extractWorkspaceSettings } from '@/lib/workspace/branding';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Copy,
  Check,
  MessageCircle,
  Search,
  ExternalLink,
  User,
  X,
  Phone,
  MessageSquare,
  Download,
  FileText,
  Loader2,
  Image as ImageIcon,
  Send,
  Link2,
  Eye,
} from 'lucide-react';
import { generatePropertyBrochurePdf, downloadPdfBlob } from '@/lib/pdf';
import { uploadAccountMedia } from '@/lib/storage/upload-media';

interface PropertyShareModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  property: Property | null;
}

export function PropertyShareModal({
  open,
  onOpenChange,
  property,
}: PropertyShareModalProps) {
  const t = useTranslations('Properties.share');
  const router = useRouter();
  const supabase = createClient();
  const { user, profile, account, accountRole, defaultCurrency } = useAuth();
  const brand = useBrand();
  const isManager = accountRole ? canManageMembers(accountRole) : false;

  const [copied, setCopied] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [sendingBrochurePdf, setSendingBrochurePdf] = useState(false);
  const [sendingMediaPath, setSendingMediaPath] = useState<string | null>(null);
  const [sendingTrackable, setSendingTrackable] = useState(false);
  const [shareStats, setShareStats] = useState<{
    view_count: number;
    total_seconds: number;
    url: string;
  } | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setSelectedContact(null);
      setContactSearch('');
    }
    onOpenChange(nextOpen);
  }

  // Server-side debounced contact search (avoids loading only the first 50 alphabetically)
  useEffect(() => {
    if (!open) return;
    let isCancelled = false;
    const trimmed = contactSearch.trim();
    const delayMs = trimmed ? 220 : 0;

    const timer = setTimeout(() => {
      void (async () => {
        setLoadingContacts(true);
        try {
          let query = supabase
            .from('contacts')
            .select('id, name, phone')
            .order('updated_at', { ascending: false })
            .limit(25);

          if (trimmed) {
            const safe = trimmed.replace(/[%_(),]/g, '');
            if (safe) {
              query = query.or(`name.ilike.%${safe}%,phone.ilike.%${safe}%`);
            }
          }

          if (!isManager && user?.id) {
            const assignedContactIds = await getAgentAssignedContactIds(
              supabase,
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

          const { data } = await query;
          if (!isCancelled && data) {
            setContacts(data as Contact[]);
          }
        } finally {
          if (!isCancelled) {
            setLoadingContacts(false);
          }
        }
      })();
    }, delayMs);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [open, contactSearch, supabase, isManager, user, profile]);

  const filteredContacts = useMemo(() => {
    return contacts.slice(0, 12);
  }, [contacts]);

  const formattedMessage = useMemo(() => {
    if (!property) return '';
    return formatPropertyShareMessage(property);
  }, [property]);

  useEffect(() => {
    if (!open || !property?.id || !selectedContact?.id) {
      const tClear = setTimeout(() => setShareStats(null), 0);
      return () => clearTimeout(tClear);
    }
    let cancelled = false;
    fetch(
      `/api/properties/share-links?property_id=${encodeURIComponent(property.id)}&contact_id=${encodeURIComponent(selectedContact.id)}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const first = data?.links?.[0];
        if (first) {
          setShareStats({
            view_count: first.view_count ?? 0,
            total_seconds: first.total_seconds ?? 0,
            url: first.url,
          });
        } else {
          setShareStats(null);
        }
      })
      .catch(() => {
        if (!cancelled) setShareStats(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, property?.id, selectedContact?.id]);

  if (!property) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(formattedMessage);
      setCopied(true);
      toast.success(t('toastCopied'));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t('toastCopyFailed'));
    }
  }

  function handleShareWhatsAppGeneric() {
    const url = `https://wa.me/?text=${encodeURIComponent(formattedMessage)}`;
    window.open(url, '_blank');
  }

  async function handleSendTrackableLink(contact: Contact) {
    if (!property || !contact.id) return;
    setSendingTrackable(true);
    try {
      const res = await fetch('/api/properties/share-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          property_id: property.id,
          contact_id: contact.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        throw new Error(data.error || t('trackableLinkFailed'));
      }
      const url = data.url as string;
      const bodyText = `${property.title}${property.location ? ` (${property.location})` : ''}\n${t('trackableMessagePrefix')}\n${url}`;

      const sendRes = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: contact.id,
          message_type: 'text',
          content_text: bodyText,
        }),
      });
      if (!sendRes.ok) {
        await navigator.clipboard?.writeText(url).catch(() => {});
        toast.info(t('trackableCopiedFallback'));
      } else {
        toast.success(t('trackableSent'));
        onOpenChange(false);
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : t('trackableLinkFailed')
      );
    } finally {
      setSendingTrackable(false);
    }
  }

  function handleSendToContact(contact: Contact) {
    if (!contact.phone) {
      toast.error(t('contactNoPhone'));
      return;
    }
    const cleanPhone = contact.phone.replace(/[^\d]/g, '');
    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(formattedMessage)}`;
    window.open(url, '_blank');
  }

  function handleChatInCrm(contact: Contact) {
    onOpenChange(false);
    const targetUrl = `/inbox?contactId=${contact.id}&text=${encodeURIComponent(formattedMessage)}`;
    router.push(targetUrl);
  }

  async function handleDownloadBrochurePdf() {
    if (!property) return;
    setGeneratingPdf(true);
    try {
      const ws = extractWorkspaceSettings(account?.settings);
      const blob = await generatePropertyBrochurePdf({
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
      const cleanTitle = (property.title || 'Property')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 30);
      downloadPdfBlob(blob, `Brochure_${cleanTitle}.pdf`);
      toast.success(t('pdfDownloaded'));
    } catch (err: unknown) {
      console.error(err);
      toast.error('Failed to generate PDF brochure');
    } finally {
      setGeneratingPdf(false);
    }
  }

  async function handleSendPdfToContact(contact: Contact) {
    if (!property || !contact.id) return;
    setSendingBrochurePdf(true);
    try {
      const ws = extractWorkspaceSettings(account?.settings);
      const blob = await generatePropertyBrochurePdf({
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
      const cleanTitle = (property.title || 'Property')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 30);
      const filename = `Brochure_${cleanTitle}.pdf`;
      const pdfFile = new File([blob], filename, { type: 'application/pdf' });

      // Upload to chat-media bucket via uploadAccountMedia
      const { publicUrl } = await uploadAccountMedia('chat-media', pdfFile);

      // Call /api/whatsapp/send with message_type: 'document'
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: contact.id,
          message_type: 'document',
          media_url: publicUrl,
          filename,
          content_text: `Brochure for ${property.title} (${property.location || 'Listing'})`,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to dispatch PDF via WhatsApp');
      }

      toast.success(t('pdfSentSuccess'));
      onOpenChange(false);
    } catch (err: unknown) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : t('pdfSendFailed'));
    } finally {
      setSendingBrochurePdf(false);
    }
  }

  async function handleSendAttachedMediaToContact(
    contact: Contact,
    item: PropertyMediaItem,
    kind: 'image' | 'document'
  ) {
    if (!property || !contact.id) return;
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
          content_text:
            kind === 'image'
              ? `${property.title}${property.location ? ` — ${property.location}` : ''}`
              : item.name,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t('mediaSendFailed'));
      }
      toast.success(t('mediaSentSuccess', { name: item.name }));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('mediaSendFailed'));
    } finally {
      setSendingMediaPath(null);
    }
  }

  const attachedImages = property.images ?? [];
  const attachedDocs = property.documents ?? [];

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[85vh] w-full max-w-[95vw] flex-col overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="border-border shrink-0 border-b px-4 pt-4 pb-3 sm:px-6 sm:pt-6">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold sm:text-lg">
            <MessageCircle className="size-5 text-emerald-500" />
            {t('title')}
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm">
            {t('description')}
          </DialogDescription>
        </DialogHeader>

        {/* Scrollable Content Container */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
          {/* Message preview block */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                {t('previewLabel')}
              </Label>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadBrochurePdf}
                  disabled={generatingPdf}
                  className="h-8 gap-1.5 text-xs"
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
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  className="h-8 gap-1.5 text-xs"
                >
                  {copied ? (
                    <Check className="size-3.5 text-green-500" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                  {copied ? t('copied') : t('copy')}
                </Button>
              </div>
            </div>

            <div className="border-border bg-muted/40 text-foreground max-h-40 overflow-y-auto rounded-lg border p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap select-all">
              {formattedMessage}
            </div>
          </div>

          {/* Contact Selection & Dual Primary Actions */}
          <div className="border-border space-y-3 border-t pt-3">
            {selectedContact ? (
              <div className="border-border/80 bg-primary/5 rounded-lg border p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="bg-primary/10 text-primary flex size-8 items-center justify-center rounded-full">
                      <User className="size-4" />
                    </div>
                    <div>
                      <p className="text-foreground text-xs font-semibold">
                        {selectedContact.name || t('unnamedLead')}
                      </p>
                      <p className="text-muted-foreground flex items-center gap-1 text-[11px]">
                        <Phone className="size-3" />
                        {selectedContact.phone || t('noPhone')}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedContact(null)}
                    className="h-7 text-xs"
                  >
                    <X className="mr-1 size-3" />
                    Change
                  </Button>
                </div>

                {/* Primary Actions for Selected Contact */}
                {shareStats && (
                  <div className="border-border bg-background/80 mt-2.5 flex items-center justify-between rounded-md border px-2.5 py-1.5 text-[11px]">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <Eye className="text-primary size-3.5" />
                      {t('viewStats', {
                        views: shareStats.view_count,
                        seconds: shareStats.total_seconds,
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(shareStats.url);
                        toast.success(t('toastCopied'));
                      }}
                      className="text-primary font-medium hover:underline"
                    >
                      {t('copyLink')}
                    </button>
                  </div>
                )}

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Button
                    type="button"
                    onClick={() => handleSendTrackableLink(selectedContact)}
                    disabled={!selectedContact.phone || sendingTrackable}
                    className="bg-primary text-primary-foreground hover:bg-primary/90 h-10 gap-2 text-xs font-medium sm:col-span-2"
                  >
                    {sendingTrackable ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Link2 className="size-4" />
                    )}
                    {t('sendTrackableLink')}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => handleSendPdfToContact(selectedContact)}
                    disabled={!selectedContact.phone || sendingBrochurePdf}
                    className="h-10 gap-2 bg-blue-600 text-xs font-medium text-white hover:bg-blue-700 sm:col-span-2"
                  >
                    {sendingBrochurePdf ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <FileText className="size-4" />
                    )}
                    {t('sendPdf')}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => handleSendToContact(selectedContact)}
                    disabled={!selectedContact.phone}
                    className="h-10 gap-2 bg-emerald-600 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="size-4" />
                    {t('openWhatsApp')}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleChatInCrm(selectedContact)}
                    className="border-primary/30 text-primary hover:bg-primary/10 h-10 gap-2 text-xs font-medium"
                  >
                    <MessageSquare className="size-4" />
                    {t('chatInCrm')}
                  </Button>
                </div>
                <p className="text-muted-foreground mt-2 text-[11px]">
                  {t('windowHint')}
                </p>

                {/* Attached Property Media (Photos & PDFs) */}
                {(attachedImages.length > 0 || attachedDocs.length > 0) && (
                  <div className="border-border/60 mt-3 space-y-2 border-t pt-3">
                    <p className="text-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
                      {t('attachedMediaLabel')}
                    </p>
                    <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                      {attachedImages.map((img) => (
                        <div
                          key={img.path}
                          className="border-border bg-background/70 flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <ImageIcon className="text-primary size-3.5 shrink-0" />
                            <span className="truncate">{img.name}</span>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={
                              !selectedContact.phone ||
                              sendingMediaPath === img.path
                            }
                            onClick={() =>
                              handleSendAttachedMediaToContact(
                                selectedContact,
                                img,
                                'image'
                              )
                            }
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
                          className="border-border bg-background/70 flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <FileText className="text-primary size-3.5 shrink-0" />
                            <span className="truncate">{doc.name}</span>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={
                              !selectedContact.phone ||
                              sendingMediaPath === doc.path
                            }
                            onClick={() =>
                              handleSendAttachedMediaToContact(
                                selectedContact,
                                doc,
                                'document'
                              )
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
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <Label className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                    {t('sendToLeadLabel')}
                  </Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleShareWhatsAppGeneric}
                    className="text-muted-foreground h-7 gap-1 text-xs hover:text-emerald-600 dark:hover:text-emerald-400"
                  >
                    <ExternalLink className="size-3" />
                    {t('openWhatsApp')} (Direct)
                  </Button>
                </div>

                <div className="relative">
                  <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
                  <Input
                    value={contactSearch}
                    onChange={(e) => setContactSearch(e.target.value)}
                    placeholder={t('searchContactPlaceholder')}
                    className="h-9 pl-8 text-xs"
                  />
                </div>

                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {loadingContacts ? (
                    <p className="text-muted-foreground py-4 text-center text-xs">
                      {t('loadingContacts')}
                    </p>
                  ) : filteredContacts.length === 0 ? (
                    <p className="text-muted-foreground py-3 text-center text-xs">
                      {t('noContactsFound')}
                    </p>
                  ) : (
                    filteredContacts.map((contact) => {
                      const nameDigits = contact.name?.replace(/\D/g, '') ?? '';
                      const phoneDigits =
                        contact.phone?.replace(/\D/g, '') ?? '';
                      const isPhoneOnlyName =
                        !contact.name ||
                        (Boolean(phoneDigits) && nameDigits === phoneDigits);
                      return (
                        <div
                          key={contact.id}
                          className="hover:bg-muted/60 hover:border-border flex items-center justify-between rounded-md border border-transparent p-2 text-xs transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedContact(contact)}
                            className="min-w-0 flex-1 pr-2 text-left"
                          >
                            <p className="text-foreground truncate font-medium">
                              {contact.name ||
                                contact.phone ||
                                t('unnamedLead')}
                            </p>
                            {(!isPhoneOnlyName || !contact.phone) && (
                              <p className="text-muted-foreground text-[11px]">
                                {contact.phone || t('noPhone')}
                              </p>
                            )}
                          </button>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleChatInCrm(contact)}
                              className="text-muted-foreground hover:text-foreground h-8 px-2 text-xs"
                            >
                              {t('chatInCrm')}
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => handleSendToContact(contact)}
                              disabled={!contact.phone}
                              className="h-8 gap-1 px-2.5 text-xs text-emerald-600 dark:text-emerald-400"
                            >
                              <MessageCircle className="size-3" />
                              {t('sendBtn')}
                            </Button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
