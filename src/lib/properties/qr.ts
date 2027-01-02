import QRCode from 'qrcode';
import { normalizePhone } from '@/lib/whatsapp/phone-utils';
import type { Property } from '@/types';

/**
 * Short stable property reference code embedded in QR pre-filled WhatsApp
 * greetings so automations/agents instantly know which hoarding or flyer
 * generated the inbound chat.
 */
export function propertyQrRefCode(propertyId: string): string {
  return `PROP-${propertyId
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 8)
    .toUpperCase()}`;
}

/**
 * Build a WhatsApp click-to-chat URL (`https://wa.me/<digits>?text=...`)
 * pre-filled with the property title, location, and stable `REF:PROP-...` tag.
 */
export function buildWhatsAppPropertyUrl(
  displayPhone: string,
  property: Pick<Property, 'id' | 'title' | 'location'>
): string | null {
  const digits = normalizePhone(displayPhone);
  if (!digits || digits.length < 7) return null;
  const ref = propertyQrRefCode(property.id);
  const locationPart = property.location ? ` (${property.location})` : '';
  const message = `Hi, I scanned the QR for ${property.title}${locationPart} [REF:${ref}]. Please share floor plans and pricing.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/**
 * Generate a crisp SVG QR code string suitable for print-scale hoarding/flyer cards.
 */
export async function generatePropertyQrSvg(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: 'svg',
    margin: 2,
    width: 320,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

/**
 * Generate a PNG Data URL QR code for direct download or raster canvas cards.
 */
export async function generatePropertyQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    margin: 2,
    width: 640,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}
