'use client';

import { useTranslations } from 'next-intl';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { EmptyIllustration } from '@/components/visuals';
import type { TenantItem } from './types';

interface TenantsTabProps {
  tenants: TenantItem[];
  totalCount: number;
  limit: number;
  offset: number;
  loading: boolean;
  search: string;
  statusFilter: string;
  tierFilter: string;
  onSearchChange: (value: string) => void;
  onStatusFilterChange: (value: string) => void;
  onTierFilterChange: (value: string) => void;
  onOffsetChange: (nextOffset: number) => void;
  onRefresh: () => void;
  onOpenDrawer: (accountId: string) => void;
  onOpenWhatsApp: (accountId: string) => void;
  onEditTenant: (tenant: TenantItem) => void;
}

export function TenantsTab({
  tenants,
  totalCount,
  limit,
  offset,
  loading,
  search,
  statusFilter,
  tierFilter,
  onSearchChange,
  onStatusFilterChange,
  onTierFilterChange,
  onOffsetChange,
  onRefresh,
  onOpenDrawer,
  onOpenWhatsApp,
  onEditTenant,
}: TenantsTabProps) {
  const t = useTranslations('SuperAdmin');

  const showingFrom = totalCount === 0 ? 0 : offset + 1;
  const showingTo = Math.min(totalCount, offset + tenants.length);
  const hasPrev = offset > 0;
  const hasNext = offset + limit < totalCount;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-foreground text-base font-semibold">
          {t('tabTenants')}
        </h2>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('searchTenants')}
            className="pl-9"
          />
        </div>
        <Select
          value={statusFilter}
          onValueChange={(v) => onStatusFilterChange(v || 'all')}
        >
          <SelectTrigger className="w-[160px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('allStatuses')}</SelectItem>
            <SelectItem value="trialing">trialing</SelectItem>
            <SelectItem value="active">active</SelectItem>
            <SelectItem value="past_due">past_due</SelectItem>
            <SelectItem value="paused">paused</SelectItem>
            <SelectItem value="canceled">canceled</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={tierFilter}
          onValueChange={(v) => onTierFilterChange(v || 'all')}
        >
          <SelectTrigger className="w-[150px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('allTiers')}</SelectItem>
            <SelectItem value="starter">starter</SelectItem>
            <SelectItem value="growth">growth</SelectItem>
            <SelectItem value="pro">pro</SelectItem>
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          onClick={onRefresh}
          className="min-h-11 md:min-h-8"
        >
          <RefreshCw className="mr-1.5 size-3.5" />
          {t('refresh')}
        </Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="text-primary size-6 animate-spin" />
        </div>
      ) : tenants.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground flex flex-col items-center py-10 text-center text-sm">
            <EmptyIllustration
              variant="super-admin-empty"
              className="mb-2 h-20 md:h-24"
            />
            <p>{t('noTenants')}</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-3">
            {tenants.map((tenant) => (
              <Card key={tenant.id}>
                <CardContent className="flex flex-col justify-between gap-4 p-4 md:flex-row md:items-center">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenDrawer(tenant.id)}
                        className="text-foreground hover:text-primary py-1.5 text-left font-semibold transition-colors md:py-0"
                      >
                        {tenant.name}
                      </button>
                      <Badge variant="outline" className="capitalize">
                        {tenant.plan_tier}
                      </Badge>
                      <Badge
                        variant={
                          tenant.subscription_status === 'active' ||
                          tenant.subscription_status === 'trialing'
                            ? 'default'
                            : 'destructive'
                        }
                      >
                        {tenant.subscription_status}
                      </Badge>
                      {tenant.whatsapp.configured && (
                        <Badge variant="secondary">
                          WA:{' '}
                          {tenant.whatsapp.registered_at
                            ? 'registered'
                            : 'unregistered'}
                        </Badge>
                      )}
                      {tenant.stripe_customer_id && (
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px]"
                        >
                          {tenant.stripe_customer_id}
                        </Badge>
                      )}
                    </div>
                    <p className="text-muted-foreground text-xs">
                      {tenant.owner_name || tenant.owner_email || '—'} ·{' '}
                      <code className="text-[11px]">{tenant.id}</code>
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {t('tenantStats', {
                        members: tenant.member_count,
                        seats: tenant.seat_limit,
                        tokens: tenant.ai_tokens_this_month.toLocaleString(),
                        cap:
                          tenant.ai_monthly_token_limit != null
                            ? tenant.ai_monthly_token_limit.toLocaleString()
                            : t('unlimited'),
                      })}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onOpenDrawer(tenant.id)}
                      className="min-h-11 md:min-h-8"
                    >
                      <Eye className="mr-1.5 size-3.5" />
                      {t('view360Btn')}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onOpenWhatsApp(tenant.id)}
                      className="min-h-11 md:min-h-8"
                    >
                      <MessageSquare className="mr-1.5 size-3.5" />
                      {t('waOpsBtn')}
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => onEditTenant(tenant)}
                      className="min-h-11 md:min-h-8"
                    >
                      <SlidersHorizontal className="mr-1.5 size-3.5" />
                      {t('editOpsBtn')}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="border-border flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
            <span className="text-muted-foreground tabular-nums">
              {t('paginationSummary', {
                from: showingFrom,
                to: showingTo,
                total: totalCount,
              })}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!hasPrev}
                onClick={() => onOffsetChange(Math.max(0, offset - limit))}
              >
                <ChevronLeft className="mr-1 size-3.5" />
                {t('prevPage')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!hasNext}
                onClick={() => onOffsetChange(offset + limit)}
              >
                {t('nextPage')}
                <ChevronRight className="ml-1 size-3.5" />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
