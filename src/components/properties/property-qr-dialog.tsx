'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  QrCode,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { Property } from '@/types';
import { formatINR } from '@/lib/currency';
import {
  buildWhatsAppPropertyUrl,
  generatePropertyQrDataUrl,
  generatePropertyQrSvg,
  propertyQrRefCode,
} from '@/lib/properties/qr';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';

interface PropertyQrDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  property: Property | null;
}

export function PropertyQrDialog({
  open,
  onOpenChange,
  property,
}: PropertyQrDialogProps) {
  const t = useTranslations('Properties.qr');
  const [phoneInput, setPhoneInput] = useState('');
  const [loadingPhone, setLoadingPhone] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Best-effort load of the connected WABA display_phone_number on open
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setLoadingPhone(true);
    }, 0);

    fetch('/api/whatsapp/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const displayPhone = data?.phone_info?.display_phone_number;
        if (typeof displayPhone === 'string' && displayPhone.trim()) {
          setPhoneInput((prev) => prev || displayPhone.trim());
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingPhone(false);
      });

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open]);

  const waUrl = useMemo(() => {
    if (!property) return null;
    return buildWhatsAppPropertyUrl(phoneInput, property);
  }, [phoneInput, property]);

  useEffect(() => {
    if (!open || !waUrl) {
      const clearTimer = setTimeout(() => setQrDataUrl(null), 0);
      return () => clearTimeout(clearTimer);
    }
    let cancelled = false;
    generatePropertyQrDataUrl(waUrl)
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, waUrl]);

  if (!property) return null;

  const refCode = propertyQrRefCode(property.id);

  async function handleCopyLink() {
    if (!waUrl) return;
    try {
      await navigator.clipboard.writeText(waUrl);
      setCopied(true);
      toast.success(t('copied'));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t('copyFailed'));
    }
  }

  async function handleDownloadSvg() {
    if (!waUrl || !property) return;
    try {
      const svg = await generatePropertyQrSvg(waUrl);
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `QR_${refCode}.svg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
      toast.success(t('downloaded'));
    } catch {
      toast.error(t('downloadFailed'));
    }
  }

  function handleDownloadPng() {
    if (!qrDataUrl || !property) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `QR_${refCode}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.success(t('downloaded'));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-full max-w-[95vw] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <QrCode className="text-primary size-5" />
            {t('title')}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {t('description')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="qr-waba-phone" className="text-xs font-medium">
              {t('phoneLabel')}
            </Label>
            <div className="relative">
              <Input
                id="qr-waba-phone"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="+91 98765 43210"
                className="h-9 pr-8 text-xs"
              />
              {loadingPhone && (
                <Loader2 className="text-muted-foreground absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 animate-spin" />
              )}
            </div>
            <p className="text-muted-foreground text-[11px]">
              {t('refHint', { code: refCode })}
            </p>
          </div>

          <div className="border-border bg-muted/30 flex flex-col items-center justify-center rounded-xl border p-5 text-center">
            {qrDataUrl ? (
              <>
                <div className="rounded-lg border bg-white p-3 shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrDataUrl}
                    alt={property.title}
                    className="size-48"
                  />
                </div>
                <p className="text-foreground mt-3 text-sm font-semibold">
                  {property.title}
                </p>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
                  {property.price && (
                    <Badge variant="secondary" className="text-[11px]">
                      {formatINR(property.price)}
                    </Badge>
                  )}
                  {property.rera_id && (
                    <Badge variant="outline" className="text-[11px]">
                      RERA: {property.rera_id}
                    </Badge>
                  )}
                </div>
              </>
            ) : (
              <p className="text-muted-foreground py-8 text-xs">
                {t('enterPhonePrompt')}
              </p>
            )}
          </div>

          {waUrl && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleDownloadPng}
                  className="h-9 gap-1.5 text-xs"
                >
                  <Download className="size-3.5" />
                  {t('downloadPng')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleDownloadSvg}
                  className="h-9 gap-1.5 text-xs"
                >
                  <Download className="size-3.5" />
                  {t('downloadSvg')}
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleCopyLink}
                  className="h-9 gap-1.5 text-xs"
                >
                  {copied ? (
                    <Check className="size-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                  {copied ? t('copied') : t('copyLink')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  nativeButton={false}
                  render={
                    <a href={waUrl} target="_blank" rel="noopener noreferrer" />
                  }
                  className="h-9 gap-1.5 text-xs"
                >
                  <ExternalLink className="size-3.5" />
                  {t('testLink')}
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
