import type { MetadataRoute } from 'next';

/**
 * Public marketing & compliance pages are hosted on `smartshiftnow.com`.
 * The CRM application subdomain (`app.smartshiftnow.com`) exposes no public
 * sitemap entries.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [];
}
