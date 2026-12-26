'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  Check,
  Copy,
  ExternalLink,
  HelpCircle,
  Mail,
  ShieldCheck,
} from 'lucide-react';

import { useAuth } from '@/hooks/use-auth';
import { useBrand } from '@/hooks/use-brand';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export function SupportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('SupportDialog');
  const { accountId, user } = useAuth();
  const brand = useBrand();
  const [copied, setCopied] = useState(false);

  const handleCopyDiagnostics = async () => {
    const info = `Workspace ID: ${accountId ?? 'N/A'}\nUser ID: ${user?.id ?? 'N/A'}`;
    try {
      await navigator.clipboard.writeText(info);
      setCopied(true);
      toast.success(t('copied'));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t('copyFailed'));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full max-w-[95vw] sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <HelpCircle className="text-primary size-5" />
            {t('title', { appName: brand.appName })}
          </DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-sm">
          <div className="border-border bg-muted/40 space-y-2 rounded-xl border p-4">
            <p className="text-foreground font-medium">{t('directSupport')}</p>
            <p className="text-muted-foreground text-xs">
              {t('directSupportDesc')}
            </p>
            <a
              href={`mailto:${brand.supportEmail}?subject=${encodeURIComponent(
                `${brand.appName} Support (${accountId ?? 'Workspace'})`
              )}`}
              className="text-primary inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
            >
              <Mail className="size-3.5" />
              {brand.supportEmail}
            </a>
          </div>

          <div className="border-border bg-card space-y-2 rounded-xl border p-4">
            <p className="text-foreground text-xs font-semibold tracking-wider uppercase">
              {t('quickTipsTitle')}
            </p>
            <ul className="text-muted-foreground list-disc space-y-1.5 pl-4 text-xs">
              <li>{t('tip24hWindow')}</li>
              <li>{t('tipPaymentMethod')}</li>
              <li>{t('tipTemplates')}</li>
            </ul>
          </div>

          <div className="border-border bg-muted/30 flex items-center justify-between gap-3 rounded-xl border p-3">
            <div className="min-w-0 text-xs">
              <p className="text-muted-foreground">{t('workspaceId')}</p>
              <p className="text-foreground truncate font-mono">
                {accountId ?? '—'}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyDiagnostics}
              className="shrink-0 gap-1.5"
            >
              {copied ? (
                <Check className="size-3.5 text-emerald-500" />
              ) : (
                <Copy className="size-3.5" />
              )}
              {t('copyIds')}
            </Button>
          </div>

          <div className="border-border flex flex-wrap items-center gap-4 border-t pt-3 text-xs">
            <a
              href={brand.privacyPolicyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
            >
              <ShieldCheck className="size-3.5" />
              {t('privacyPolicy')}
              <ExternalLink className="size-3" />
            </a>
            <a
              href={brand.termsOfServiceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
            >
              {t('termsOfService')}
              <ExternalLink className="size-3" />
            </a>
            <a
              href={brand.dataDeletionUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
            >
              {t('dataDeletion')}
              <ExternalLink className="size-3" />
            </a>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
