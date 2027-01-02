/**
 * Canonical lead source options shared across Contacts filters, ContactForm
 * creation/edit, and Pipelines filters so portal/webhook/CP sources remain
 * selectable and are never silently coerced into "Other".
 *
 * Re-exported from `@/lib/constants/real-estate` (single source of truth).
 */
export {
  KNOWN_LEAD_SOURCES,
  CONTACT_FORM_SOURCES,
} from '@/lib/constants/real-estate';
