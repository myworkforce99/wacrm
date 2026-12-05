import type { Conversation, Contact, LeadDetail, Tag } from '@/types';

/**
 * Conversation select that embeds the contact, its tags, and its 1-to-1
 * real estate lead_details, so the Inbox can filter conversations by tag,
 * source, configuration, and budget without a second round-trip.
 * `contact_tags(tags(*))` returns the join rows; {@link normalizeConversation}
 * flattens them onto `contact.tags` and normalizes `contact.lead_details`.
 */
export const CONVERSATION_SELECT =
  '*, contact:contacts(*, contact_tags(tags(*)), lead_details(*))';

/** Raw shape returned by {@link CONVERSATION_SELECT} before flattening. */
type RawContact = Omit<Contact, 'lead_details'> & {
  contact_tags?: { tags: Tag | null }[];
  lead_details?: Partial<LeadDetail> | Partial<LeadDetail>[] | null;
};
type RawConversation = Omit<Conversation, 'contact'> & {
  contact?: RawContact | null;
};

/**
 * Flatten the embedded `contact_tags(tags(*))` join into `contact.tags`
 * and normalize `lead_details` into a single object (or null).
 * Safe to call on rows fetched with {@link CONVERSATION_SELECT}; a row with
 * no contact (e.g. a freshly-inserted conversation) passes through untouched.
 */
export function normalizeConversation(raw: RawConversation): Conversation {
  const rawContact = raw.contact;
  if (!rawContact) return raw as Conversation;

  const { contact_tags, lead_details, ...contact } = rawContact;
  const normalizedLeadDetails = Array.isArray(lead_details)
    ? (lead_details[0] ?? null)
    : (lead_details ?? null);
  return {
    ...raw,
    contact: {
      ...contact,
      ...(normalizedLeadDetails !== null
        ? { lead_details: normalizedLeadDetails }
        : {}),
      tags: (contact_tags ?? [])
        .map((ct) => ct.tags)
        .filter((t): t is Tag => t != null),
    },
  };
}

export function normalizeConversations(
  rows: RawConversation[]
): Conversation[] {
  return rows.map(normalizeConversation);
}

export type BudgetFilterRange =
  'under_50l' | '50l_1cr' | '1cr_2cr' | 'above_2cr';

export interface ContactFilters {
  /** Tag ids; a conversation matches if its contact has ANY of them (OR). */
  tagIds: string[];
  /** Optional legacy company match, or null for no company filter. */
  company?: string | null;
  /** Lead source match (e.g. '99acres', 'Meta Lead Ads'), or null. */
  source?: string | null;
  /** Preferred BHK configuration (e.g. '3BHK'), or null. */
  configuration?: string | null;
  /** Target budget bracket in INR, or null. */
  budget?: BudgetFilterRange | null;
}

export function getContactSource(contact?: Contact | null): string | null {
  const src =
    contact?.lead_details?.source?.trim() || contact?.lead_source?.trim();
  return src || null;
}

function matchesBudgetRange(
  contact: Contact | undefined,
  range: BudgetFilterRange
): boolean {
  const ld = contact?.lead_details;
  if (!ld) return false;
  const min = ld.budget_min;
  const max = ld.budget_max;
  if (min == null && max == null) return false;
  const ref = max ?? min ?? 0;
  switch (range) {
    case 'under_50l':
      return ref < 5_000_000;
    case '50l_1cr':
      return ref >= 5_000_000 && ref < 10_000_000;
    case '1cr_2cr':
      return ref >= 10_000_000 && ref <= 20_000_000;
    case 'above_2cr':
      return ref > 20_000_000;
  }
}

/**
 * Whether a conversation passes the contact-based Inbox filters.
 * Empty `tagIds` and null facets are no-ops, so the default (no filters)
 * always matches. Tags use OR logic, consistent with Broadcast audiences.
 */
export function matchesContactFilters(
  conversation: Conversation,
  {
    tagIds,
    company = null,
    source = null,
    configuration = null,
    budget = null,
  }: ContactFilters
): boolean {
  if (tagIds.length > 0) {
    const contactTagIds = conversation.contact?.tags ?? [];
    if (!contactTagIds.some((t) => tagIds.includes(t.id))) return false;
  }

  if (company !== null && conversation.contact?.company?.trim() !== company) {
    return false;
  }

  if (source !== null && getContactSource(conversation.contact) !== source) {
    return false;
  }

  if (configuration !== null) {
    const configs =
      conversation.contact?.lead_details?.configuration_preference ?? [];
    if (!configs.includes(configuration)) return false;
  }

  if (budget !== null && !matchesBudgetRange(conversation.contact, budget)) {
    return false;
  }

  return true;
}

export type AssigneeFilter = 'all' | 'mine' | 'unassigned';

/**
 * Filter conversations by assignment status:
 *  - 'all': includes all conversations
 *  - 'mine': only conversations where assigned_agent_id matches currentUserId
 *  - 'unassigned': only conversations where assigned_agent_id is null / undefined
 */
export function matchesAssigneeFilter(
  conversation: Conversation,
  filter: AssigneeFilter,
  currentUserId: string | null
): boolean {
  if (filter === 'mine') {
    return !!currentUserId && conversation.assigned_agent_id === currentUserId;
  }
  if (filter === 'unassigned') {
    return !conversation.assigned_agent_id;
  }
  return true;
}
