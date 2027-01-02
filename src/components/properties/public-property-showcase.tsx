'use client';

import { useEffect, useMemo, useRef } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Compass,
  ExternalLink,
  FileText,
  IndianRupee,
  MapPin,
  Maximize,
  MessageCircle,
  AlertTriangle,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Property } from '@/types';
import { formatCurrency, formatINR } from '@/lib/currency';
import { formatConfiguration } from '@/lib/properties/format-configuration';
import { propertyQrRefCode } from '@/lib/properties/qr';
import { normalizePhone } from '@/lib/whatsapp/phone-utils';
import { EmiCalculator } from '@/components/properties/emi-calculator';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface PublicPropertyShowcaseProps {
  token: string;
  property: Property;
  agencyName: string;
  agencyAddress: string | null;
  agencyReraNo: string | null;
  defaultCurrency: string;
  whatsappPhone: string | null;
}

export function PublicPropertyShowcase({
  token,
  property,
  agencyName,
  agencyAddress,
  agencyReraNo,
  defaultCurrency,
  whatsappPhone,
}: PublicPropertyShowcaseProps) {
  const t = useTranslations('PublicProperty');
  const viewSentRef = useRef(false);
  const lastPingAtRef = useRef<number>(0);

  useEffect(() => {
    const endpoint = `/api/public/property-share/${encodeURIComponent(token)}/beacon`;
    lastPingAtRef.current = Date.now();

    if (!viewSentRef.current) {
      viewSentRef.current = true;
      void fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'view', delta_seconds: 0 }),
      }).catch(() => {});
    }

    const flushDuration = (useBeacon: boolean) => {
      if (document.visibilityState === 'hidden' && !useBeacon) return;
      const now = Date.now();
      const elapsedSec = Math.min(
        300,
        Math.max(0, Math.round((now - lastPingAtRef.current) / 1000))
      );
      if (elapsedSec < 3) return;
      lastPingAtRef.current = now;
      const payload = JSON.stringify({
        event: 'duration',
        delta_seconds: elapsedSec,
      });

      if (
        useBeacon &&
        typeof navigator !== 'undefined' &&
        navigator.sendBeacon
      ) {
        const blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon(endpoint, blob);
      } else {
        void fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    };

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        flushDuration(false);
      }
    }, 15_000);

    const onVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        flushDuration(true);
      } else {
        lastPingAtRef.current = Date.now();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityOrHide);
    window.addEventListener('pagehide', onVisibilityOrHide);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityOrHide);
      window.removeEventListener('pagehide', onVisibilityOrHide);
    };
  }, [token]);

  const listingStatus = property.listing_status ?? 'available';

  const whatsappHref = useMemo(() => {
    const digits = whatsappPhone ? normalizePhone(whatsappPhone) : '';
    if (!digits) return null;
    const ref = propertyQrRefCode(property.id);
    const text =
      listingStatus === 'sold'
        ? `Hi, I saw ${property.title} [REF:${ref}] is sold out. Could you share similar available properties?`
        : `Hi, I viewed ${property.title} [REF:${ref}] and would like to schedule a site visit.`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  }, [whatsappPhone, property.id, property.title, listingStatus]);

  const formattedPrice =
    typeof property.price === 'number' && property.price > 0
      ? defaultCurrency === 'INR'
        ? formatINR(property.price)
        : formatCurrency(property.price, defaultCurrency)
      : null;

  const images = property.images ?? [];
  const documents = property.documents ?? [];

  return (
    <div className="mx-auto max-w-3xl px-4 pt-6 pb-28 sm:px-6 sm:pb-12">
      {/* Agency Header */}
      <header className="border-border mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl">
            <Building2 className="size-5" />
          </div>
          <div className="min-w-0">
            <p className="text-foreground truncate text-sm font-bold">
              {agencyName}
            </p>
            {(agencyReraNo || agencyAddress) && (
              <p className="text-muted-foreground truncate text-xs">
                {[agencyReraNo ? `RERA: ${agencyReraNo}` : null, agencyAddress]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </div>
        </div>
        <Badge
          variant="outline"
          className={
            listingStatus === 'available'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : listingStatus === 'reserved'
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : 'border-destructive/30 bg-destructive/10 text-destructive'
          }
        >
          {t(`status.${listingStatus}`)}
        </Badge>
      </header>

      {/* Hero Title + Price */}
      <section className="mb-6 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {property.configuration && (
            <Badge className="bg-primary text-primary-foreground px-2.5 py-0.5 text-xs font-bold">
              {formatConfiguration(property.configuration, property.bedrooms)}
            </Badge>
          )}
          {property.property_type && (
            <Badge variant="secondary" className="text-xs">
              {property.property_type}
            </Badge>
          )}
          {property.rera_id ? (
            <Badge
              variant="outline"
              className="border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300"
            >
              <CheckCircle2 className="mr-1 size-3" />
              RERA: {property.rera_id}
            </Badge>
          ) : (
            <Badge
              variant="outline"
              className="border-amber-500/30 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300"
            >
              <AlertTriangle className="mr-1 size-3" />
              {t('reraPending')}
            </Badge>
          )}
        </div>

        <h1 className="text-foreground text-2xl font-bold tracking-tight sm:text-3xl">
          {property.title}
        </h1>

        {(property.project_name || property.builder_name) && (
          <p className="text-muted-foreground text-sm">
            {[property.project_name, property.builder_name]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {formattedPrice && (
            <div className="flex items-center gap-1.5 text-xl font-bold sm:text-2xl">
              <IndianRupee className="text-primary size-5" />
              <span>{formattedPrice}</span>
            </div>
          )}
          {property.location && (
            <div className="text-muted-foreground flex items-center gap-1.5 text-sm">
              <MapPin className="text-primary size-4 shrink-0" />
              <span>{property.location}</span>
            </div>
          )}
        </div>
      </section>

      {/* Gallery */}
      {images.length > 0 && (
        <section className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {images.map((img) => (
            <a
              key={img.path}
              href={img.url}
              target="_blank"
              rel="noopener noreferrer"
              className="border-border bg-muted/40 aspect-video overflow-hidden rounded-xl border"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.url}
                alt={img.name}
                className="h-full w-full object-cover"
              />
            </a>
          ))}
        </section>
      )}

      {/* Key Specs */}
      <Card className="mb-6">
        <CardContent className="grid gap-4 p-5 sm:grid-cols-2">
          {property.carpet_area && (
            <div className="flex items-center gap-3">
              <Maximize className="text-primary size-4 shrink-0" />
              <div>
                <p className="text-muted-foreground text-xs">
                  {t('carpetArea')}
                </p>
                <p className="text-sm font-semibold">
                  {property.carpet_area} sq ft
                </p>
              </div>
            </div>
          )}
          {property.facing && (
            <div className="flex items-center gap-3">
              <Compass className="text-primary size-4 shrink-0" />
              <div>
                <p className="text-muted-foreground text-xs">{t('facing')}</p>
                <p className="text-sm font-semibold">{property.facing}</p>
              </div>
            </div>
          )}
          {property.possession_status && (
            <div className="flex items-center gap-3">
              <Calendar className="text-primary size-4 shrink-0" />
              <div>
                <p className="text-muted-foreground text-xs">
                  {t('possession')}
                </p>
                <p className="text-sm font-semibold capitalize">
                  {property.possession_status.replace(/_/g, ' ')}
                </p>
              </div>
            </div>
          )}
          {typeof property.units_available === 'number' && (
            <div className="flex items-center gap-3">
              <Building2 className="text-primary size-4 shrink-0" />
              <div>
                <p className="text-muted-foreground text-xs">
                  {t('unitsAvailable')}
                </p>
                <p className="text-sm font-semibold">
                  {property.units_available}
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Google Maps Pin & Brochures */}
      {(property.maps_url || documents.length > 0) && (
        <section className="mb-6 space-y-3">
          {property.maps_url && (
            <a
              href={property.maps_url}
              target="_blank"
              rel="noopener noreferrer"
              className="border-border bg-card hover:bg-muted/50 flex min-h-11 items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium transition-colors"
            >
              <span className="flex items-center gap-2">
                <MapPin className="text-primary size-4" />
                {t('openInMaps')}
              </span>
              <ExternalLink className="text-muted-foreground size-4" />
            </a>
          )}
          {documents.length > 0 && (
            <Card>
              <CardContent className="space-y-2 p-4">
                <p className="text-muted-foreground text-xs font-semibold uppercase">
                  {t('brochures')}
                </p>
                {documents.map((doc) => (
                  <a
                    key={doc.path}
                    href={doc.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="border-border bg-muted/30 hover:bg-muted/60 flex min-h-11 items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition-colors"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <FileText className="text-primary size-4 shrink-0" />
                      <span className="truncate">{doc.name}</span>
                    </span>
                    <ExternalLink className="text-muted-foreground size-3.5 shrink-0" />
                  </a>
                ))}
              </CardContent>
            </Card>
          )}
        </section>
      )}

      {/* Sold-out notice */}
      {listingStatus === 'sold' && (
        <div className="border-destructive/30 bg-destructive/10 text-destructive mb-6 flex items-start gap-2.5 rounded-xl border p-4 text-xs sm:text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p>{t('soldNotice')}</p>
        </div>
      )}

      {/* EMI Calculator */}
      {listingStatus !== 'sold' &&
        typeof property.price === 'number' &&
        property.price > 0 && (
          <section className="mb-6">
            <EmiCalculator propertyPrice={property.price} />
          </section>
        )}

      {/* Desktop CTA */}
      {whatsappHref && (
        <div className="hidden sm:block">
          <Button
            size="lg"
            nativeButton={false}
            render={
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
              />
            }
            className="w-full gap-2 bg-emerald-600 text-white hover:bg-emerald-700"
          >
            <MessageCircle className="size-5" />
            {listingStatus === 'sold' ? t('similarCta') : t('whatsappCta')}
          </Button>
        </div>
      )}

      {/* Sticky Mobile CTA */}
      {whatsappHref && (
        <div className="bg-background/95 border-border fixed inset-x-0 bottom-0 z-30 border-t p-3 backdrop-blur sm:hidden">
          <Button
            size="lg"
            nativeButton={false}
            render={
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
              />
            }
            className="min-h-11 w-full gap-2 bg-emerald-600 text-white hover:bg-emerald-700"
          >
            <MessageCircle className="size-5" />
            {listingStatus === 'sold' ? t('similarCta') : t('whatsappCta')}
          </Button>
        </div>
      )}
    </div>
  );
}
