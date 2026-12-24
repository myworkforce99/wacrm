import { describe, expect, it } from 'vitest';
import sitemap from './sitemap';
import robots from './robots';
import { APP_SITE_URL } from '@/lib/brand';

describe('SEO routes (sitemap & robots)', () => {
  it('exposes public landing and compliance routes in sitemap', () => {
    const entries = sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls).toEqual([
      `${APP_SITE_URL}/`,
      `${APP_SITE_URL}/privacy`,
      `${APP_SITE_URL}/terms`,
      `${APP_SITE_URL}/data-deletion`,
    ]);
  });

  it('disallows private dashboard, super-admin, and api routes in robots.txt', () => {
    const cfg = robots();
    const rule = Array.isArray(cfg.rules) ? cfg.rules[0] : cfg.rules;
    expect(rule?.disallow).toEqual(
      expect.arrayContaining(['/super-admin', '/dashboard', '/api'])
    );
    expect(rule?.allow).toEqual(
      expect.arrayContaining(['/', '/privacy', '/terms', '/data-deletion'])
    );
    expect(cfg.sitemap).toBe(`${APP_SITE_URL}/sitemap.xml`);
  });
});
