import { describe, expect, it, vi } from 'vitest';
import {
  APP_BG_HEX,
  APP_BRAND_HEX,
  APP_DEFAULT_AGENCY_NAME,
  APP_DESCRIPTION,
  APP_MONOGRAM,
  APP_NAME,
  APP_SHORT_NAME,
} from './brand';

describe('brand constants', () => {
  it('exposes non-empty commercial branding strings', () => {
    expect(APP_NAME.length).toBeGreaterThan(0);
    expect(APP_SHORT_NAME.length).toBeGreaterThan(0);
    expect(APP_MONOGRAM).toBe(APP_NAME.charAt(0).toUpperCase());
    expect(APP_DESCRIPTION.length).toBeGreaterThan(0);
    expect(APP_DEFAULT_AGENCY_NAME).toContain(APP_NAME);
    expect(APP_BRAND_HEX).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(APP_BG_HEX).toMatch(/^#[0-9a-fA-F]{6}$/);
  });

  it('does not contain legacy template or demo brand strings', () => {
    const combined = [
      APP_NAME,
      APP_SHORT_NAME,
      APP_DESCRIPTION,
      APP_DEFAULT_AGENCY_NAME,
    ].join(' ');
    expect(combined.toLowerCase()).not.toContain('wacrm');
    expect(combined.toLowerCase()).not.toContain('template');
    expect(combined.toLowerCase()).not.toContain('demo');
  });

  it('falls back to app.smartshiftnow.com and contact@smartshiftnow.com when NEXT_PUBLIC_SITE_URL is an ngrok tunnel', async () => {
    const orig = process.env.NEXT_PUBLIC_SITE_URL;
    process.env.NEXT_PUBLIC_SITE_URL = 'https://demo-tunnel.ngrok-free.dev';
    vi.resetModules();
    const fresh = await import('./brand');
    expect(fresh.APP_NAME).toBe('SmartShift CRM');
    expect(fresh.APP_DOMAIN).toBe('app.smartshiftnow.com');
    expect(fresh.APP_SUPPORT_EMAIL).toBe('contact@smartshiftnow.com');
    expect(fresh.PARENT_SITE_URL).toBe('https://smartshiftnow.com');
    if (orig === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = orig;
  });
});
