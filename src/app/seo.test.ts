import { describe, expect, it } from 'vitest';
import sitemap from './sitemap';
import robots from './robots';

describe('SEO routes (app subdomain policy)', () => {
  it('returns no public sitemap entries on the CRM app host', () => {
    expect(sitemap()).toEqual([]);
  });

  it('disallows search engine indexing across the CRM app host', () => {
    const cfg = robots();
    const rule = Array.isArray(cfg.rules) ? cfg.rules[0] : cfg.rules;
    expect(rule?.disallow).toEqual(['/']);
    expect(cfg.sitemap).toBeUndefined();
  });
});
