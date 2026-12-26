'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Info, ShieldAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PlatformBannerState {
  maintenance_banner_active: boolean;
  maintenance_banner_message: string | null;
  maintenance_banner_tone: 'info' | 'warning' | 'critical' | null;
}

/**
 * Displays an operator-configured platform maintenance or incident banner
 * above dashboard pages whenever `maintenance_banner_active` is enabled.
 * Renders nothing when inactive or if `/api/platform/status` has no banner.
 */
export function MaintenanceBanner() {
  const [banner, setBanner] = useState<PlatformBannerState | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void fetch('/api/platform/status')
        .then((res) => (res.ok ? res.json() : null))
        .then((data: PlatformBannerState | null) => {
          if (!cancelled && data?.maintenance_banner_active) {
            setBanner(data);
          }
        })
        .catch(() => {
          // Best-effort status check; silent fail on network hiccup.
        });
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  if (
    !banner?.maintenance_banner_active ||
    !banner.maintenance_banner_message
  ) {
    return null;
  }

  const tone = banner.maintenance_banner_tone ?? 'info';
  const Icon =
    tone === 'critical'
      ? ShieldAlert
      : tone === 'warning'
        ? AlertTriangle
        : Info;

  return (
    <div
      role="status"
      className={cn(
        'mb-4 flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm',
        tone === 'critical' &&
          'border-destructive/40 bg-destructive/10 text-destructive',
        tone === 'warning' &&
          'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
        tone === 'info' &&
          'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300'
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <p className="leading-snug font-medium">
        {banner.maintenance_banner_message}
      </p>
    </div>
  );
}
