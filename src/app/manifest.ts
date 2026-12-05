import { MetadataRoute } from 'next';
import {
  APP_BG_HEX,
  APP_BRAND_HEX,
  APP_DESCRIPTION,
  APP_NAME,
  APP_SHORT_NAME,
} from '@/lib/brand';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_SHORT_NAME,
    description: APP_DESCRIPTION,
    start_url: '/',
    display: 'standalone',
    background_color: APP_BG_HEX,
    theme_color: APP_BRAND_HEX,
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
