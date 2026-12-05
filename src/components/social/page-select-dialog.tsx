'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Check, Loader2 } from 'lucide-react';
import { Instagram, Facebook } from '@/components/social/icons';
import { toast } from 'sonner';

interface PageOption {
  id: string;
  name: string;
  avatarUrl: string | null;
}

interface PageSelectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConnected: (platform: string, pageName: string) => void;
}

export function PageSelectDialog({
  open,
  onOpenChange,
  onConnected,
}: PageSelectDialogProps) {
  const t = useTranslations('SocialMedia.pageSelect');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [platform, setPlatform] = useState<string>('facebook');
  const [pages, setPages] = useState<PageOption[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/social/select-page');
        const data = (await res.json()) as {
          platform?: string;
          pages?: PageOption[];
        };
        if (cancelled) return;
        if (!res.ok || !data.pages?.length) {
          toast.error(t('loadError'));
          onOpenChange(false);
          return;
        }
        setPlatform(data.platform ?? 'facebook');
        setPages(data.pages);
        setSelectedId(data.pages[0].id);
      } catch {
        if (!cancelled) {
          toast.error(t('loadError'));
          onOpenChange(false);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, onOpenChange, t]);

  const handleCancel = async () => {
    await fetch('/api/social/select-page', { method: 'DELETE' }).catch(
      () => {}
    );
    onOpenChange(false);
  };

  const handleConfirm = async () => {
    if (!selectedId) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/social/select-page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page_id: selectedId }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        platform?: string;
        pageName?: string;
        error?: string;
      };
      if (!res.ok || !data.success) {
        throw new Error(data.error || t('saveError'));
      }
      onOpenChange(false);
      onConnected(data.platform ?? platform, data.pageName ?? '');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('saveError'));
    } finally {
      setSubmitting(false);
    }
  };

  const isInstagram = platform === 'instagram';

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !submitting) {
          void handleCancel();
        }
      }}
    >
      <DialogContent className="w-full max-w-[95vw] p-4 sm:max-w-md sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
            {isInstagram ? (
              <Instagram className="size-5 text-pink-600 dark:text-pink-400" />
            ) : (
              <Facebook className="size-5 text-blue-600 dark:text-blue-400" />
            )}
            {t('title')}
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm">
            {t('description')}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="text-muted-foreground size-6 animate-spin" />
          </div>
        ) : (
          <div className="max-h-72 space-y-2 overflow-y-auto py-1">
            {pages.map((page) => {
              const selected = page.id === selectedId;
              return (
                <button
                  key={page.id}
                  type="button"
                  onClick={() => setSelectedId(page.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors ${
                    selected
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-card hover:bg-muted/60'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar className="h-9 w-9 shrink-0">
                      {page.avatarUrl ? (
                        <AvatarImage src={page.avatarUrl} alt={page.name} />
                      ) : null}
                      <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                        {page.name.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="text-foreground truncate text-sm font-medium">
                        {page.name}
                      </p>
                      <p className="text-muted-foreground truncate font-mono text-[11px]">
                        {page.id}
                      </p>
                    </div>
                  </div>
                  {selected && (
                    <Check className="text-primary size-4 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleCancel()}
            disabled={submitting}
          >
            {t('cancel')}
          </Button>
          <Button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={loading || submitting || !selectedId}
          >
            {submitting ? (
              <>
                <Loader2 className="mr-1.5 size-4 animate-spin" />
                {t('connecting')}
              </>
            ) : (
              t('confirm')
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
