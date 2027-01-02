import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const h = vi.hoisted(() => ({
  getPlatformBranding: vi.fn(),
}));

vi.mock('@/lib/platform/config', () => ({
  getPlatformBranding: h.getPlatformBranding,
}));

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
}));

import manifest from './manifest';
import GlobalError from './global-error';
import { DEFAULT_BRAND_CONFIG } from '@/lib/brand';

describe('manifest & global-error branding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('serves dynamic platform branding in manifest.webmanifest', async () => {
    h.getPlatformBranding.mockResolvedValue({
      ...DEFAULT_BRAND_CONFIG,
      appName: 'Custom Realty CRM',
      appShortName: 'Custom CRM',
    });

    const result = await manifest();
    expect(result.name).toBe('Custom Realty CRM');
    expect(result.short_name).toBe('Custom CRM');
    expect(result.description).toBe(DEFAULT_BRAND_CONFIG.appDescription);
    expect(result.theme_color).toBe(DEFAULT_BRAND_CONFIG.appBrandHex);
    expect(result.background_color).toBe(DEFAULT_BRAND_CONFIG.appBgHex);
  });

  it('renders the brand title inside GlobalError <head>', () => {
    const html = renderToStaticMarkup(
      React.createElement(GlobalError, {
        error: Object.assign(new Error('boom'), { digest: 'err-123' }),
      })
    );
    expect(html).toContain(`<title>${DEFAULT_BRAND_CONFIG.appName}</title>`);
  });
});
