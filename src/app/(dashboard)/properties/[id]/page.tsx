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
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ErrorIllustration } from '@/components/visuals';
import { useAuth } from '@/hooks/use-auth';
import { useCan } from '@/hooks/use-can';
import { formatCurrency, formatINR } from '@/lib/currency';
import { formatConfiguration } from '@/lib/properties/format-configuration';

import { EmiCalculator } from '@/components/properties/emi-calculator';
import { PropertyShareModal } from '@/components/properties/property-share-modal';

export default function PropertyDetailPage() {
  const t = useTranslations('Properties.detail');
  const params = useParams();
  const router = useRouter();
  const supabase = createClient();
  const { account } = useAuth();
  const canShare = useCan('send-messages');
  const defaultCurrency = account?.default_currency || 'INR';
  const [shareOpen, setShareOpen] = useState(false);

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
            <div className="mt-2">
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
        {canShare && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShareOpen(true)}
            className="min-h-11 gap-1.5 lg:min-h-0"
          >
            <Share2 className="size-4" />
            {t('shareProperty')}
          </Button>
        )}
      </div>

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
    </div>
  );
}
