import type { SupabaseClient } from '@supabase/supabase-js';
import type { SiteVisit, SiteVisitOutcome, SiteVisitStatus } from '@/types';

export const SITE_VISIT_SELECT = '*';

export class SiteVisitError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'SiteVisitError';
    this.status = status;
  }
}

export function serializeSiteVisit(row: Record<string, unknown>): SiteVisit {
  return {
    id: row.id as string,
    account_id: row.account_id as string,
    contact_id: (row.contact_id as string | null) ?? null,
    property_id: (row.property_id as string | null) ?? null,
    assigned_agent_id: (row.assigned_agent_id as string | null) ?? null,
    scheduled_at: (row.scheduled_at as string | null) ?? undefined,
    status: row.status as SiteVisitStatus,
    notes: (row.notes as string | null) ?? undefined,
    reminded_24h: Boolean(row.reminded_24h),
    reminded_2h: Boolean(row.reminded_2h),
    pickup_required: Boolean(row.pickup_required),
    pickup_location: (row.pickup_location as string | null) ?? null,
    outcome: (row.outcome as SiteVisitOutcome | null) ?? null,
    outcome_feedback: (row.outcome_feedback as string | null) ?? null,
    outcome_logged_at: (row.outcome_logged_at as string | null) ?? null,
    outcome_prompted_at: (row.outcome_prompted_at as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
  };
}

export async function getSiteVisitById(
  db: SupabaseClient,
  accountId: string,
  siteVisitId: string
): Promise<SiteVisit | null> {
  const { data, error } = await db
    .from('site_visits')
    .select(SITE_VISIT_SELECT)
    .eq('id', siteVisitId)
    .eq('account_id', accountId)
    .maybeSingle();
  if (error || !data) return null;
  return serializeSiteVisit(data as Record<string, unknown>);
}

/**
 * Verify that any non-null `contact_id` / `property_id` supplied to the
 * service-role `/api/v1/site-visits` endpoints belongs to `accountId`.
 * Because `ctx.supabase` bypasses RLS, skipping this check would allow
 * linking a site visit to another tenant's contact or property UUID.
 */
export async function assertSiteVisitReferences(
  db: SupabaseClient,
  accountId: string,
  refs: {
    contactId?: string | null;
    propertyId?: string | null;
  }
): Promise<void> {
  if (typeof refs.contactId === 'string') {
    const { data: contact, error } = await db
      .from('contacts')
      .select('id')
      .eq('id', refs.contactId)
      .eq('account_id', accountId)
      .maybeSingle();
    if (error) {
      console.error('[api/v1/site-visits] contact lookup error:', error);
      throw new SiteVisitError('Failed to verify contact_id', 500);
    }
    if (!contact) {
      throw new SiteVisitError('Contact not found', 404);
    }
  }

  if (typeof refs.propertyId === 'string') {
    const { data: property, error } = await db
      .from('properties')
      .select('id')
      .eq('id', refs.propertyId)
      .eq('account_id', accountId)
      .maybeSingle();
    if (error) {
      console.error('[api/v1/site-visits] property lookup error:', error);
      throw new SiteVisitError('Failed to verify property_id', 500);
    }
    if (!property) {
      throw new SiteVisitError('Property not found', 404);
    }
  }
}
