import type { MetadataRoute } from 'next';
import { getPlatformBranding } from '@/lib/platform/config';

export const dynamic = 'force-dynamic';

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const brand = await getPlatformBranding();

  return {
    name: brand.appName,
    short_name: brand.appShortName,
    description: brand.appDescription,
    start_url: '/',
    display: 'standalone',
    background_color: brand.appBgHex,
    theme_color: brand.appBrandHex,
    icons: [
      {
        src: '/icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
