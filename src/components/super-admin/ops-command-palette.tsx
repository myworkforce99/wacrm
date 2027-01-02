'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Building2,
  Eye,
  Loader2,
  MessageSquare,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { TenantItem } from './types';

interface OpsCommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTenants: TenantItem[];
  onOpenDrawer: (accountId: string) => void;
  onOpenWhatsApp: (accountId: string) => void;
  onEditTenant: (tenant: TenantItem) => void;
}

export function OpsCommandPalette({
  open,
  onOpenChange,
  initialTenants,
  onOpenDrawer,
  onOpenWhatsApp,
  onEditTenant,
}: OpsCommandPaletteProps) {
  const t = useTranslations('SuperAdmin');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TenantItem[]>(initialTenants);
  const [loading, setLoading] = useState(false);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  // Live debounced search against /api/super-admin/tenants
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      const timer = setTimeout(() => {
        setResults(initialTenants.slice(0, 12));
        setLoading(false);
      }, 0);
      return () => clearTimeout(timer);
    }

    const timer = setTimeout(() => {
      void (async () => {
        setLoading(true);
        try {
          const params = new URLSearchParams({
            q: trimmed,
            limit: '15',
            offset: '0',
          });
          const res = await fetch(
            `/api/super-admin/tenants?${params.toString()}`,
            { cache: 'no-store' }
          );
          if (res.ok) {
            const data = await res.json();
            setResults((data.tenants ?? []) as TenantItem[]);
          }
        } finally {
          setLoading(false);
        }
      })();
    }, 180);

    return () => clearTimeout(timer);
  }, [open, query, initialTenants]);

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setQuery('');
    }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="border-border bg-popover w-[calc(100vw-1rem)] max-w-xl gap-0 p-0 sm:w-full sm:max-w-xl">
        <DialogHeader className="border-border border-b px-4 py-3">
          <DialogTitle className="text-sm font-semibold">
            {t('paletteTitle')}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {t('paletteDesc')}
          </DialogDescription>
        </DialogHeader>

        <div className="border-border relative border-b px-3 py-2.5">
          <Search className="text-muted-foreground absolute top-1/2 left-5 size-4 -translate-y-1/2" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('palettePlaceholder')}
            className="border-0 bg-transparent pl-8 shadow-none focus-visible:ring-0"
          />
          {loading && (
            <Loader2 className="text-muted-foreground absolute top-1/2 right-5 size-4 -translate-y-1/2 animate-spin" />
          )}
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center text-xs">
              {t('noTenants')}
            </p>
          ) : (
            <div className="space-y-1">
              {results.map((item) => (
                <div
                  key={item.id}
                  className="hover:bg-muted/60 flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenChange(false);
                      onOpenDrawer(item.id);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <Building2 className="text-muted-foreground size-3.5 shrink-0" />
                        <span className="text-foreground truncate text-sm font-medium">
                          {item.name}
                        </span>
                      </span>
                      <Badge
                        variant="outline"
                        className="text-[10px] capitalize"
                      >
                        {item.plan_tier}
                      </Badge>
                      <Badge
                        variant={
                          item.subscription_status === 'active' ||
                          item.subscription_status === 'trialing'
                            ? 'secondary'
                            : 'destructive'
                        }
                        className="text-[10px]"
                      >
                        {item.subscription_status}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground mt-0.5 truncate text-[11px]">
                      {item.owner_email || item.owner_name || item.id}
                      {item.whatsapp.phone_number_id
                        ? ` · WA:${item.whatsapp.phone_number_id}`
                        : ''}
                      {item.stripe_customer_id
                        ? ` · ${item.stripe_customer_id}`
                        : ''}
                    </p>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        handleOpenChange(false);
                        onOpenDrawer(item.id);
                      }}
                    >
                      <Eye className="mr-1 size-3.5" />
                      {t('view360Btn')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={t('waOpsBtn')}
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        handleOpenChange(false);
                        onOpenWhatsApp(item.id);
                      }}
                    >
                      <MessageSquare className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={t('editOpsBtn')}
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        handleOpenChange(false);
                        onEditTenant(item);
                      }}
                    >
                      <SlidersHorizontal className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
