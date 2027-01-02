import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TIMEZONE,
  extractWorkspaceSettings,
  formatDateInTimezone,
  formatWorkspaceCurrency,
  isValidIanaTimezone,
} from './branding';

describe('workspace branding helpers', () => {
  it('validates IANA timezones safely', () => {
    expect(isValidIanaTimezone('Asia/Kolkata')).toBe(true);
    expect(isValidIanaTimezone('America/New_York')).toBe(true);
    expect(isValidIanaTimezone('Invalid/Zone_123')).toBe(false);
  });

  it('extracts defaults when settings are absent or invalid', () => {
    expect(extractWorkspaceSettings(null)).toEqual({
      timezone: DEFAULT_TIMEZONE,
      logo_url: null,
      rera_registration_no: null,
      rera_portal_url: null,
      business_address: null,
    });

    expect(
      extractWorkspaceSettings({
        timezone: 'Not/A_Zone',
        logo_url: 'https://cdn.example.com/logo.png',
        rera_registration_no: 'PRM/KA/RERA/1251/446',
        rera_portal_url: 'https://rera.karnataka.gov.in',
        business_address: 'MG Road, Bengaluru',
      })
    ).toEqual({
      timezone: DEFAULT_TIMEZONE,
      logo_url: 'https://cdn.example.com/logo.png',
      rera_registration_no: 'PRM/KA/RERA/1251/446',
      rera_portal_url: 'https://rera.karnataka.gov.in',
      business_address: 'MG Road, Bengaluru',
    });

    expect(
      extractWorkspaceSettings({
        rera_portal_url: 'javascript:alert(1)',
      }).rera_portal_url
    ).toBeNull();
  });

  it('formats dates in the requested workspace timezone', () => {
    const formatted = formatDateInTimezone(
      '2026-06-15T20:30:00.000Z',
      'Asia/Kolkata',
      {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }
    );
    // 20:30 UTC -> 02:00 AM next day in IST (+05:30)
    expect(formatted).toContain('16');
    expect(formatted).toContain('Jun');
  });

  it('formats INR with L/Cr scale and other currencies via Intl', () => {
    expect(formatWorkspaceCurrency(15000000, 'INR')).toBe('₹1.5 Cr');
    expect(formatWorkspaceCurrency(150000, 'USD')).toContain('150,000');
  });
});
