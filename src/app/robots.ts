import type { MetadataRoute } from 'next';

/**
 * The CRM application host (`app.smartshiftnow.com`) is intentionally
 * non-indexed; public marketing and legal URLs are indexed on the parent
 * brand website (`smartshiftnow.com`).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        disallow: ['/'],
      },
    ],
  };
}
