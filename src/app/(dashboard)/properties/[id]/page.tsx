'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useQuery } from '@tanstack/react-query';
import type { Property } from '@/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  MapPin,
  Building,
  IndianRupee,
  Bed,
  ChevronLeft,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Maximize,
  FileText,
  Image as ImageIcon,
  ExternalLink,
  Share2,
  QrCode,
  Megaphone,
} from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ErrorIllustration } from '@/components/visuals';
import { useAuth } from '@/hooks/use-auth';
import { useCan } from '@/hooks/use-can';
import { canManageMembers } from '@/lib/auth/roles';
import { formatCurrency, formatINR } from '@/lib/currency';
import { formatConfiguration } from '@/lib/properties/format-configuration';

import { EmiCalculator } from '@/components/properties/emi-calculator';
import { PropertyShareModal } from '@/components/properties/property-share-modal';
import { PropertyQrDialog } from '@/components/properties/property-qr-dialog';
import { PropertyFormModal } from '@/components/properties/property-form-modal';
import { PropertyDeleteDialog } from '@/components/properties/property-delete-dialog';
import { ScheduleVisitSheet } from '@/components/site-visits/schedule-visit-sheet';
import { CostSheetModal } from '@/components/contacts/cost-sheet-modal';
import { Pencil, Trash2, CalendarPlus, FileSpreadsheet } from 'lucide-react';

export default function PropertyDetailPage() {
  const t = useTranslations('Properties.detail');
  const params = useParams();
  const router = useRouter();
  const supabase = createClient();
  const { account, accountRole } = useAuth();
  const canShare = useCan('send-messages');
  const canCreateBroadcast = useCan('create-broadcast');
  const canManageInventory = accountRole
    ? canManageMembers(accountRole)
    : false;
  const defaultCurrency = account?.default_currency || 'INR';
  const [shareOpen, setShareOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [visitOpen, setVisitOpen] = useState(false);
  const [costSheetOpen, setCostSheetOpen] = useState(false);

  const propertyId = params?.id as string | undefined;

  const {
    data: property = null,
    isLoading: loading,
    isError: loadError,
    refetch,
  } = useQuery({
    queryKey: ['property', propertyId],
    queryFn: async () => {
      if (!propertyId) return null;
      const { data, error } = await supabase
        .from('properties')
        .select('*')
        .eq('id', propertyId)
        .maybeSingle();

      if (error) throw error;
      return data as Property | null;
    },
    enabled: !!propertyId,
  });

  const { data: metrics } = useQuery({
    queryKey: ['property-metrics', propertyId],
    queryFn: async () => {
      if (!propertyId) return null;
      const [visitsRes, dealsRes, linksRes] = await Promise.all([
        supabase
          .from('site_visits')
          .select('id, status')
          .eq('property_id', propertyId),
        supabase
          .from('deals')
          .select('id, status')
          .eq('property_id', propertyId)
          .eq('status', 'open'),
        supabase
          .from('property_share_links')
          .select('view_count')
          .eq('property_id', propertyId),
      ]);
      const visitsList = (visitsRes.data ?? []) as Array<{ status?: string }>;
      const upcomingVisits = visitsList.filter(
        (v) => v.status === 'pending' || v.status === 'confirmed'
      ).length;
      const totalViews = (
        (linksRes.data ?? []) as Array<{ view_count?: number }>
      ).reduce((sum, row) => sum + (row.view_count ?? 0), 0);
      return {
        upcomingVisits,
        totalVisits: visitsList.length,
        openDeals: (dealsRes.data ?? []).length,
        totalViews,
      };
    },
    enabled: !!propertyId,
  });

  if (loading) {
    return (
      <div className="flex h-full flex-col items-center justify-center">
        <Loader2 className="text-primary size-8 animate-spin" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
        <AlertTriangle className="text-destructive size-8" />
        <p className="text-foreground text-sm font-medium">{t('errorLoad')}</p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            {t('retry')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push('/properties')}
          >
            {t('backToProperties')}
          </Button>
        </div>
      </div>
    );
  }

  if (!property) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
        <ErrorIllustration variant="not-found" className="h-24 md:h-28" />
        <p className="text-muted-foreground">{t('notFound')}</p>
        <Button variant="link" onClick={() => router.push('/properties')}>
          {t('backToProperties')}
        </Button>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('backToProperties')}
            onClick={() => router.push('/properties')}
            className="size-11 shrink-0 lg:size-9"
          >
            <ChevronLeft className="size-5" />
          </Button>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h2 className="text-foreground min-w-0 text-xl font-bold break-words sm:text-2xl">
                {property.title}
              </h2>
              {property.configuration && (
                <Badge
                  variant="default"
                  className="bg-primary text-primary-foreground shrink-0 px-3 py-1 text-sm font-bold"
                >
                  {formatConfiguration(
                    property.configuration,
                    property.bedrooms
                  )}
                </Badge>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {property.listing_status && (
                <Badge
                  variant="outline"
                  className={
                    property.listing_status === 'available'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : property.listing_status === 'reserved'
                        ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        : 'border-destructive/30 bg-destructive/10 text-destructive'
                  }
                >
                  {t(`listingStatus.${property.listing_status}`)}
                  {typeof property.units_available === 'number'
                    ? ` (${property.units_available})`
                    : ''}
                </Badge>
              )}
              {property.rera_id ? (
                <Badge
                  variant="outline"
                  className="h-auto max-w-full border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-left leading-snug whitespace-normal text-emerald-700 dark:text-emerald-300"
                >
                  <CheckCircle2 className="mr-1 size-3 shrink-0" />
                  <span>RERA: {property.rera_id}</span>
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="h-auto max-w-full border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-left leading-snug whitespace-normal text-amber-700 dark:text-amber-300"
                >
                  <AlertTriangle className="mr-1 size-3 shrink-0" />
                  <span>{t('reraMissingBanner')}</span>
                </Badge>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManageInventory && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditOpen(true)}
                className="min-h-11 gap-1.5 lg:min-h-0"
              >
                <Pencil className="size-4" />
                {t('edit')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDeleteOpen(true)}
                className="text-destructive hover:bg-destructive/10 min-h-11 gap-1.5 lg:min-h-0"
              >
                <Trash2 className="size-4" />
                {t('delete')}
              </Button>
            </>
          )}
          {canShare && property.listing_status !== 'sold' && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setVisitOpen(true)}
              className="min-h-11 gap-1.5 lg:min-h-0"
            >
              <CalendarPlus className="size-4" />
              {t('scheduleVisit')}
            </Button>
          )}
          {canShare && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCostSheetOpen(true)}
              className="min-h-11 gap-1.5 lg:min-h-0"
            >
              <FileSpreadsheet className="size-4" />
              {t('costSheet')}
            </Button>
          )}
          {canShare && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setQrOpen(true)}
                className="min-h-11 gap-1.5 lg:min-h-0"
              >
                <QrCode className="size-4" />
                {t('qrCode')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShareOpen(true)}
                className="min-h-11 gap-1.5 lg:min-h-0"
              >
                <Share2 className="size-4" />
                {t('shareProperty')}
              </Button>
            </>
          )}
          {canCreateBroadcast &&
            (property.listing_status === 'sold' ? (
              <Button
                variant="secondary"
                size="sm"
                disabled
                title={t('soldNoNotify')}
                className="min-h-11 gap-1.5 opacity-60 lg:min-h-0"
              >
                <Megaphone className="size-4" />
                {t('notifyMatchingLeads')}
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                nativeButton={false}
                render={
                  <Link
                    href={(() => {
                      const params = new URLSearchParams({
                        audience: 'lead_segment',
                        propertyTitle: property.title,
                      });
                      if (property.configuration)
                        params.set('config', property.configuration);
                      if (property.location)
                        params.set('location', property.location);
                      if (property.price && property.price > 0)
                        params.set(
                          'minBudget',
                          String(Math.round(property.price * 0.8))
                        );
                      return `/broadcasts/new?${params.toString()}`;
                    })()}
                  />
                }
                className="min-h-11 gap-1.5 lg:min-h-0"
              >
                <Megaphone className="size-4" />
                {t('notifyMatchingLeads')}
              </Button>
            ))}
        </div>
      </div>

      {metrics && (
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-card border-border/80 rounded-xl border px-4 py-3">
            <p className="text-muted-foreground text-xs">
              {t('metricsVisits')}
            </p>
            <p className="text-foreground mt-0.5 text-lg font-bold">
              {metrics.upcomingVisits}{' '}
              <span className="text-muted-foreground text-xs font-normal">
                / {metrics.totalVisits}
              </span>
            </p>
          </div>
          <div className="bg-card border-border/80 rounded-xl border px-4 py-3">
            <p className="text-muted-foreground text-xs">{t('metricsDeals')}</p>
            <p className="text-foreground mt-0.5 text-lg font-bold">
              {metrics.openDeals}
            </p>
          </div>
          <div className="bg-card border-border/80 rounded-xl border px-4 py-3">
            <p className="text-muted-foreground text-xs">{t('metricsViews')}</p>
            <p className="text-foreground mt-0.5 text-lg font-bold">
              {metrics.totalViews}
            </p>
          </div>
        </div>
      )}

      <Card>
        <CardContent className="p-6">
          <div className="grid gap-6 sm:grid-cols-2">
            {property.price && (
              <div className="flex items-center gap-3">
                <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-full">
                  <IndianRupee className="size-5" />
                </div>
                <div>
                  <p className="text-muted-foreground text-sm font-medium">
                    {t('price')}
                  </p>
                  <p className="text-lg font-semibold">
                    {defaultCurrency === 'INR'
                      ? formatINR(property.price)
                      : formatCurrency(property.price, defaultCurrency)}
                  </p>
                </div>
              </div>
            )}

            {property.location && (
              <div className="flex items-center gap-3">
                <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-full">
                  <MapPin className="size-5" />
                </div>
                <div>
                  <p className="text-muted-foreground text-sm font-medium">
                    {t('location')}
                  </p>
                  <p className="text-lg font-semibold">{property.location}</p>
                </div>
              </div>
            )}

            {property.property_type && (
              <div className="flex items-center gap-3">
                <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-full">
                  <Building className="size-5" />
                </div>
                <div>
                  <p className="text-muted-foreground text-sm font-medium">
                    {t('type')}
                  </p>
                  <p className="text-lg font-semibold">
                    {property.property_type}
                  </p>
                </div>
              </div>
            )}

            {property.bedrooms !== undefined && property.bedrooms !== null && (
              <div className="flex items-center gap-3">
                <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-full">
                  <Bed className="size-5" />
                </div>
                <div>
                  <p className="text-muted-foreground text-sm font-medium">
                    {t('bedrooms')}
                  </p>
                  <p className="text-lg font-semibold">{property.bedrooms}</p>
                </div>
              </div>
            )}

            {property.possession_status && (
              <div className="flex items-center gap-3">
                <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-full">
                  <Calendar className="size-5" />
                </div>
                <div>
                  <p className="text-muted-foreground text-sm font-medium">
                    {t('possessionStatus')}
                  </p>
                  <p className="text-lg font-semibold capitalize">
                    {property.possession_status.replace(/_/g, ' ')}
                  </p>
                </div>
              </div>
            )}

            {property.carpet_area && (
              <div className="flex items-center gap-3">
                <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-full">
                  <Maximize className="size-5" />
                </div>
                <div>
                  <p className="text-muted-foreground text-sm font-medium">
                    {t('carpetArea')}
                  </p>
                  <p className="text-lg font-semibold">
                    {property.carpet_area} sq ft
                  </p>
                </div>
              </div>
            )}

            {property.maps_url && (
              <div className="flex items-center gap-3">
                <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-full">
                  <MapPin className="size-5" />
                </div>
                <div>
                  <p className="text-muted-foreground text-sm font-medium">
                    {t('mapPin')}
                  </p>
                  <a
                    href={property.maps_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary inline-flex items-center gap-1 text-sm font-semibold hover:underline"
                  >
                    {t('openMaps')}
                    <ExternalLink className="size-3.5" />
                  </a>
                </div>
              </div>
            )}
          </div>

          {property.tags && property.tags.length > 0 && (
            <div className="border-border mt-8 border-t pt-6">
              <p className="text-muted-foreground mb-3 text-sm font-medium">
                {t('tags')}
              </p>
              <div className="flex flex-wrap gap-2">
                {property.tags.map((tag, i) => (
                  <Badge key={i} variant="secondary">
                    {tag}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Attached Photos & PDF Brochures */}
      {((property.images && property.images.length > 0) ||
        (property.documents && property.documents.length > 0)) && (
        <div className="grid gap-6 lg:grid-cols-2">
          {property.images && property.images.length > 0 && (
            <Card>
              <CardContent className="space-y-3 p-6">
                <div className="flex items-center gap-2">
                  <ImageIcon className="text-primary size-4" />
                  <h2 className="text-sm font-semibold">{t('photosTitle')}</h2>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {property.images.map((img) => (
                    <a
                      key={img.path}
                      href={img.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="border-border bg-muted/40 group relative aspect-video overflow-hidden rounded-lg border"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={img.url}
                        alt={img.name}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    </a>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {property.documents && property.documents.length > 0 && (
            <Card>
              <CardContent className="space-y-3 p-6">
                <div className="flex items-center gap-2">
                  <FileText className="text-primary size-4" />
                  <h2 className="text-sm font-semibold">
                    {t('documentsTitle')}
                  </h2>
                </div>
                <div className="space-y-2">
                  {property.documents.map((doc) => (
                    <a
                      key={doc.path}
                      href={doc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="border-border bg-muted/30 hover:bg-muted/60 flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs transition-colors lg:min-h-0"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileText className="text-primary size-4 shrink-0" />
                        <span className="truncate font-medium">{doc.name}</span>
                      </div>
                      <ExternalLink className="text-muted-foreground size-3.5 shrink-0" />
                    </a>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Section R7: EMI Calculator */}
      <div className="mt-6">
        <EmiCalculator propertyPrice={property.price ?? null} />
      </div>

      <PropertyShareModal
        open={shareOpen}
        onOpenChange={setShareOpen}
        property={property}
      />

      <PropertyQrDialog
        open={qrOpen}
        onOpenChange={setQrOpen}
        property={property}
      />

      <PropertyFormModal
        open={editOpen}
        onOpenChange={setEditOpen}
        property={property}
        onSaved={() => void refetch()}
      />

      <PropertyDeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        property={property}
        onDeleted={() => router.push('/properties')}
      />

      <ScheduleVisitSheet
        open={visitOpen}
        onOpenChange={setVisitOpen}
        defaultPropertyId={property.id}
        onSuccess={() => void refetch()}
      />

      <CostSheetModal
        open={costSheetOpen}
        onOpenChange={setCostSheetOpen}
        propertyId={property.id}
      />
    </div>
  );
}
