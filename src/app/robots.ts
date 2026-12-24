import type { MetadataRoute } from 'next';
import { APP_SITE_URL } from '@/lib/brand';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/privacy', '/terms', '/data-deletion'],
        disallow: [
          '/super-admin',
          '/dashboard',
          '/api',
          '/inbox',
          '/contacts',
          '/pipelines',
          '/properties',
          '/site-visits',
          '/social-media',
          '/team',
          '/automations',
          '/flows',
          '/broadcasts',
          '/integrations',
          '/agents',
          '/notifications',
          '/settings',
          '/billing',
          '/join',
        ],
      },
    ],
    sitemap: `${APP_SITE_URL}/sitemap.xml`,
  };
}
