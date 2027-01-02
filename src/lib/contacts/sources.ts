/**
 * Canonical lead source options shared across Contacts filters, ContactForm
 * creation/edit, and Pipelines filters so portal/webhook/CP sources remain
 * selectable and are never silently coerced into "Other".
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
