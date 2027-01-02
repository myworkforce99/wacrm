import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppPropertyUrl,
  generatePropertyQrDataUrl,
  generatePropertyQrSvg,
  propertyQrRefCode,
} from './qr';

describe('property WhatsApp QR helpers', () => {
  it('builds a stable PROP-XXXXXXXX reference code', () => {
    expect(propertyQrRefCode('11111111-2222-3333-4444-555555555555')).toBe(
      'PROP-11111111'
    );
  });

  it('constructs a prefilled wa.me URL with normalized digits and REF code', () => {
    const url = buildWhatsAppPropertyUrl('+91 98765 43210', {
      id: 'abcd1234-0000-0000-0000-000000000000',
      title: 'Skyline Residency',
      location: 'Sector 62, Noida',
    });

    expect(url).not.toBeNull();
    expect(url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    const decoded = decodeURIComponent(url!.split('?text=')[1]);
    expect(decoded).toContain('Skyline Residency');
    expect(decoded).toContain('Sector 62, Noida');
    expect(decoded).toContain('REF:PROP-ABCD1234');
  });

  it('returns null when phone is missing or too short', () => {
    expect(
      buildWhatsAppPropertyUrl('', {
        id: 'abcd1234',
        title: 'Test',
      })
    ).toBeNull();
    expect(
      buildWhatsAppPropertyUrl('123', {
        id: 'abcd1234',
        title: 'Test',
      })
    ).toBeNull();
  });

  it('generates valid SVG and PNG data URL outputs', async () => {
    const targetUrl = 'https://wa.me/919876543210?text=Hello';
    const [svg, dataUrl] = await Promise.all([
      generatePropertyQrSvg(targetUrl),
      generatePropertyQrDataUrl(targetUrl),
    ]);
    expect(svg).toContain('<svg');
    expect(svg).toContain('</svg>');
    expect(dataUrl).toMatch(/^data:image\/png;base64,/);
  });
});
