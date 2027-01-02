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

export interface PipelineTemplateDef {
  id: string;
  label: string;
  description: string;
  stages: ReadonlyArray<{ name: string; color: string; position: number }>;
}

export const PIPELINE_TEMPLATES: readonly PipelineTemplateDef[] = [
  {
    id: 'residential_sales',
    label: 'Residential Sales (Default)',
    description: 'Standard home-buyer journey from inquiry to token paid.',
    stages: CANONICAL_RE_PIPELINE_STAGES,
  },
  {
    id: 'rental_leasing',
    label: 'Rental / Leasing',
    description: 'Fast-turn residential rental pipeline.',
    stages: [
      { name: 'Inquiry', color: '#3b82f6', position: 0 },
      { name: 'Shortlisted', color: '#8b5cf6', position: 1 },
      { name: 'Visit', color: '#ec4899', position: 2 },
      { name: 'Token / Offer', color: '#f59e0b', position: 3 },
      { name: 'Agreement Signed', color: '#10b981', position: 4 },
    ],
  },
  {
    id: 'commercial_leasing',
    label: 'Commercial Leasing',
    description: 'Office & retail leasing from audit to executed lease.',
    stages: [
      { name: 'Inquiry', color: '#3b82f6', position: 0 },
      { name: 'Requirement Audit', color: '#6366f1', position: 1 },
      { name: 'Site Inspection', color: '#ec4899', position: 2 },
      { name: 'LOI / Negotiation', color: '#f59e0b', position: 3 },
      { name: 'Lease Executed', color: '#10b981', position: 4 },
    ],
  },
  {
    id: 'channel_partner',
    label: 'Channel Partner / Referral',
    description: 'Track CP registrations through commission settlement.',
    stages: [
      { name: 'CP Registered', color: '#3b82f6', position: 0 },
      { name: 'Contacted', color: '#8b5cf6', position: 1 },
      { name: 'Visit', color: '#ec4899', position: 2 },
      { name: 'Booking', color: '#f59e0b', position: 3 },
      { name: 'Commission Settled', color: '#10b981', position: 4 },
    ],
  },
] as const;

export interface BroadcastSegmentPreset {
  id: string;
  label: string;
  filters: ReadonlyArray<{
    field: string;
    operator: 'contains' | 'equals' | 'gte';
    value: string;
  }>;
}

export const BROADCAST_SEGMENT_PRESETS: readonly BroadcastSegmentPreset[] = [
  {
    id: '3bhk_buyers',
    label: '3BHK+ Buyers',
    filters: [
      {
        field: 'configuration_preference',
        operator: 'contains',
        value: '3BHK',
      },
    ],
  },
  {
    id: 'investors',
    label: 'Investors',
    filters: [{ field: 'intent', operator: 'equals', value: 'Investment' }],
  },
  {
    id: 'high_budget_1cr',
    label: 'High-Budget (≥ ₹1 Cr)',
    filters: [{ field: 'budget_max', operator: 'gte', value: '10000000' }],
  },
  {
    id: 'portal_99acres',
    label: '99acres Leads',
    filters: [{ field: 'source', operator: 'equals', value: '99acres' }],
  },
] as const;

export interface RoutingRulePreset {
  id: string;
  label: string;
  priority: number;
  condition_type:
    | 'source'
    | 'budget_gte'
    | 'budget_lte'
    | 'location_contains'
    | 'configuration';
  condition_value: string;
  action_type: 'assign_to_role';
  action_value: 'admin' | 'agent' | 'owner';
}

export const ROUTING_RULE_PRESETS: readonly RoutingRulePreset[] = [
  {
    id: 'high_value_admin',
    label: 'Budget ≥ ₹1 Cr → Admin',
    priority: 100,
    condition_type: 'budget_gte',
    condition_value: '10000000',
    action_type: 'assign_to_role',
    action_value: 'admin',
  },
  {
    id: 'walkin_admin',
    label: 'Walk-in → Admin',
    priority: 90,
    condition_type: 'source',
    condition_value: 'Walk-in',
    action_type: 'assign_to_role',
    action_value: 'admin',
  },
  {
    id: 'cp_admin',
    label: 'Channel Partner → Admin',
    priority: 85,
    condition_type: 'source',
    condition_value: 'Channel Partner',
    action_type: 'assign_to_role',
    action_value: 'admin',
  },
  {
    id: 'ctwa_agent',
    label: 'Meta CTWA → Agent RR',
    priority: 50,
    condition_type: 'source',
    condition_value: 'Meta CTWA',
    action_type: 'assign_to_role',
    action_value: 'agent',
  },
] as const;

export const AGENT_TARGET_PRESETS = [
  { id: 'junior', label: 'Junior (15 / 2)', visits: 15, bookings: 2 },
  { id: 'standard', label: 'Standard (25 / 4)', visits: 25, bookings: 4 },
  { id: 'senior', label: 'Senior (35 / 6)', visits: 35, bookings: 6 },
] as const;

export const VISIT_FEEDBACK_CHIPS = [
  'Liked floor plan',
  'Budget stretch',
  'Checking with family',
  'Location too far',
  'Wants ready-to-move',
  'Needs loan pre-approval',
  'Requested cost sheet',
] as const;

export const TASK_QUICK_PRESETS = [
  {
    id: 'callback_2h',
    label: 'Call back (2h)',
    title: 'Call back lead',
    hoursOffset: 2,
  },
  {
    id: 'cost_sheet_1d',
    label: 'Cost sheet (1d)',
    title: 'Send updated cost sheet',
    hoursOffset: 24,
  },
  {
    id: 'visit_pickup',
    label: 'Confirm pickup',
    title: 'Confirm site visit pickup & location',
    hoursOffset: 6,
  },
  {
    id: 'loan_check',
    label: 'Loan check',
    title: 'Check home loan pre-approval status',
    hoursOffset: 48,
  },
  {
    id: 'family_followup',
    label: 'Family follow-up',
    title: 'Follow up after family discussion',
    hoursOffset: 72,
  },
] as const;

export const EXTENDED_PROPERTY_AMENITIES = [
  'Swimming Pool',
  'Clubhouse',
  'Gym',
  'Gated Security',
  'Power Backup',
  'Vastu Compliant',
  'Corner Unit',
  'Metro Connectivity',
  'Covered Parking',
  'Children Play Area',
  'Ready OC Received',
  'EV Charging',
  'Solar Power',
  '24x7 Water Supply',
  'Rainwater Harvesting',
  'Senior Citizen Area',
  'Main Road Facing',
  'Near School / Hospital',
  'High Rental Demand',
] as const;

export interface AiKnowledgeSnippet {
  id: string;
  label: string;
  title: string;
  content: string;
}

export const AI_KNOWLEDGE_STARTER_SNIPPETS: readonly AiKnowledgeSnippet[] = [
  {
    id: 'kyc_checklist',
    label: 'Booking & KYC Checklist',
    title: 'Booking & KYC Document Checklist',
    content:
      'Required documents for property booking:\n- Aadhaar Card & PAN Card (all applicants)\n- 2 passport-size photographs per applicant\n- Last 6 months bank statement\n- Salaried buyers: last 3 months salary slips + Form 16\n- Self-employed buyers: last 2–3 years ITR with computation\n- Booking token cheque / UTR reference\n\nReplace this note with any developer-specific requirements.',
  },
  {
    id: 'tax_overview',
    label: 'Stamp Duty, Registration & GST',
    title: 'Statutory Taxes: GST, Stamp Duty & Registration',
    content:
      'General India guidance (update with your state rates):\n- Ready-to-move units with Occupancy Certificate (OC): 0% GST.\n- Open residential plots: 0% GST.\n- Under-construction residential units: typically 5% GST (1% for qualifying affordable housing).\n- Stamp duty: varies by state (commonly 4%–7%; some states offer concessions for female buyers).\n- Registration charges: state-specific flat cap or percentage of agreement value.\n\nAlways verify final amounts on the official cost sheet before booking.',
  },
  {
    id: 'home_loan_faq',
    label: 'Home Loan & Pre-Approval FAQ',
    title: 'Home Loan & Pre-Approval FAQ',
    content:
      'Home loan guidance for buyers:\n- Typical LTV financing covers up to 75%–85% of agreement value depending on property slab and eligibility.\n- Pre-approval helps lock budget clarity before site visits.\n- Add your agency preferred banking partners and loan advisor contact details here.',
  },
  {
    id: 'visit_pickup_policy',
    label: 'Site Visit & Pickup Policy',
    title: 'Site Visit Timings & Complimentary Pickup',
    content:
      'Experience center & sample flat timings:\n- Open daily: [10:00 AM – 7:00 PM] (replace with your schedule).\n- Complimentary cab pickup: available on request [within X km]. Please share your pickup address and preferred time at least 2 hours prior.\n- Advance confirmation: reply CONFIRM or RESCHEDULE to visit reminders.',
  },
] as const;

export const RERA_PORTAL_PRESETS = [
  { label: 'MahaRERA', url: 'https://maharera.maharashtra.gov.in' },
  { label: 'Karnataka RERA', url: 'https://rera.karnataka.gov.in' },
  { label: 'Haryana RERA', url: 'https://haryanarera.gov.in' },
  { label: 'UP RERA', url: 'https://www.up-rera.in' },
  { label: 'India Directory', url: 'https://rera.gov.in' },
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
