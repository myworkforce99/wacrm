/**
 * Deep-Link Query Parameter Helpers
 *
 * Pure helpers for hydrating dashboard pages (`/inbox`, `/contacts`,
 * `/properties`) from URL search params without duplicating parsing logic.
 */

export interface ContactsDeepLinkParams {
  search: string | null;
  tag: string | null;
  contactId: string | null;
  assignee: string | null;
}

export function parseInboxContactParam(
  params: Pick<URLSearchParams, 'get'>
): string | null {
  const contactId = params.get('contactId')?.trim();
  if (contactId) return contactId;
  const legacyContact = params.get('contact')?.trim();
  return legacyContact || null;
}

export function parseContactsDeepLinkParams(
  params: Pick<URLSearchParams, 'get'>
): ContactsDeepLinkParams {
  const search = params.get('q')?.trim() || null;
  const tag = params.get('tag')?.trim() || null;
  const contactId = params.get('contactId')?.trim() || null;
  const unassigned = params.get('unassigned') === 'true';
  const assignedTo = params.get('assigned_to')?.trim() || null;

  return {
    search,
    tag,
    contactId,
    assignee: unassigned ? 'unassigned' : assignedTo,
  };
}

export function resolveTagIdFromParam(
  tagParam: string,
  tags: Array<{ id: string; name: string }>
): string | null {
  const normalized = tagParam.trim().toLowerCase();
  if (!normalized) return null;

  const exactId = tags.find((t) => t.id.toLowerCase() === normalized);
  if (exactId) return exactId.id;

  const slugMatch = tags.find(
    (t) =>
      t.name.trim().toLowerCase() === normalized ||
      t.name.trim().toLowerCase().replace(/\s+/g, '-') === normalized
  );
  return slugMatch?.id ?? null;
}

export function parsePropertiesSearchParam(
  params: Pick<URLSearchParams, 'get'>
): string | null {
  const search = params.get('search')?.trim();
  return search || null;
}
