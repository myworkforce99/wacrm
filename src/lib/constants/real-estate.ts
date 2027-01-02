/**
 * Canonical real estate domain constants shared across UI forms, filters,
 * AI lead extraction, conversational flows, routing rules, and demo seeders.
 *
 * Keep DB preset migrations (`seed_re_presets_for_account`) aligned with
 * these values.
 */

export const KNOWN_LEAD_SOURCES = [
  '99acres',
  'MagicBricks',
  'Housing.com',
  'NoBroker',
  'JustDial',
  'MetaLeadAds',
  'Meta CTWA',
  'Channel Partner',
  'Hoarding / QR',
  'Gmail',
  'Walk-in',
  'Referral',
  'Meta Ads',
  'Google Ads',
  'Manual Entry',
] as const;

export const CONTACT_FORM_SOURCES = [...KNOWN_LEAD_SOURCES, 'Other'] as const;

export const PROPERTY_TYPES = [
  'Apartment',
  'Villa',
  'Plot',
  'Commercial',
  'Penthouse',
  'Builder Floor',
] as const;

export type CanonicalPropertyType = (typeof PROPERTY_TYPES)[number];

/**
 * Canonical buyer configuration preferences for lead filtering and
 * qualification. Includes both BHK options and asset-class options.
 * Single source of truth used in /properties, /site-visits, contacts, flows,
 * and AI extraction.
 */
export const PROPERTY_CONFIGURATIONS = [
  'Studio',
  '1BHK',
  '2BHK',
  '3BHK',
  '4BHK',
  '5+ BHK',
  'Villa',
  'Plot',
  'Commercial',
] as const;

export type PropertyConfiguration = (typeof PROPERTY_CONFIGURATIONS)[number];

export const BUYER_INTENTS = ['End Use', 'Investment', 'Rental Yield'] as const;

export type BuyerIntent = (typeof BUYER_INTENTS)[number];

export const CANONICAL_RE_PIPELINE_STAGES = [
  { name: 'New', color: '#3b82f6', position: 0 },
  { name: 'Contacted', color: '#8b5cf6', position: 1 },
  { name: 'Site Visit', color: '#ec4899', position: 2 },
  { name: 'Negotiation', color: '#f59e0b', position: 3 },
  { name: 'Booking / Token Paid', color: '#10b981', position: 4 },
] as const;

/**
 * Normalize configuration strings from legacy seed data, JSON strings, or
 * interactive flow reply tokens into canonical `PROPERTY_CONFIGURATIONS`
 * values where possible.
 */
export function normalizeConfigurationToken(
  token: string | null | undefined
): string {
  if (!token) return '';
  let raw = token.trim();
  if (!raw) return '';

  // Legacy JSON shape e.g. '{"bedrooms":3,"bathrooms":2}'
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as {
        bedrooms?: number;
        configuration?: string;
      };
      if (
        typeof parsed.configuration === 'string' &&
        parsed.configuration.trim()
      ) {
        raw = parsed.configuration.trim();
      } else if (typeof parsed.bedrooms === 'number' && parsed.bedrooms > 0) {
        return parsed.bedrooms >= 5 ? '5+ BHK' : `${parsed.bedrooms}BHK`;
      }
    } catch {
      // Fall through to plain token normalization.
    }
  }

  const cleaned = raw.toLowerCase().replace(/\s+/g, '');
  if (cleaned === 'studio') return 'Studio';
  if (cleaned === '1bhk') return '1BHK';
  if (cleaned === '2bhk') return '2BHK';
  if (cleaned === '3bhk') return '3BHK';
  if (cleaned === '4bhk') return '4BHK';
  if (cleaned === '5bhk' || cleaned === '5+bhk' || cleaned === '5bhk+') {
    return '5+ BHK';
  }
  if (cleaned === '3bhk_plus' || cleaned === '3bhk+' || cleaned === '3+bhk') {
    return '3BHK';
  }
  if (cleaned === 'villa') return 'Villa';
  if (cleaned === 'plot') return 'Plot';
  if (cleaned === 'commercial') return 'Commercial';
  if (cleaned === 'penthouse') return 'Penthouse';
  if (cleaned === 'builderfloor') return 'Builder Floor';
  return raw;
}

/**
 * Map free-form or legacy AI-extracted buyer intent strings onto canonical
 * `BUYER_INTENTS` values. Returns null when unrecognized.
 */
export function normalizeBuyerIntent(
  raw: string | null | undefined
): BuyerIntent | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');
  if (
    cleaned === 'end use' ||
    cleaned === 'self use' ||
    cleaned === 'selfuse' ||
    cleaned === 'personal use' ||
    cleaned === 'own use' ||
    cleaned === 'buy'
  ) {
    return 'End Use';
  }
  if (
    cleaned === 'investment' ||
    cleaned === 'investor' ||
    cleaned === 'invest'
  ) {
    return 'Investment';
  }
  if (
    cleaned === 'rental yield' ||
    cleaned === 'rental' ||
    cleaned === 'rent' ||
    cleaned === 'lease'
  ) {
    return 'Rental Yield';
  }
  return null;
}
