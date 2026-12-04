import type { SupabaseClient } from '@supabase/supabase-js';
import {
  findOrCreateContact,
  resolveAuditUserId,
  setContactTags,
} from '@/lib/api/v1/contacts';
import { isUniqueViolation } from '@/lib/contacts/dedupe';
import { runAutomationsForTrigger } from '@/lib/automations/engine';
import type { NormalizedPortalLead } from '@/lib/schemas/portal-lead';

export interface IngestPortalLeadResult {
  contactId: string;
  conversationId: string | null;
  created: boolean;
  source: string;
}

/**
 * Map display/payload source names to the canonical key used inside
 * `accounts.portal_connections`.
 */
export function resolvePortalConnectionKey(source: string): string {
  const s = source.trim().toLowerCase();
  if (s.includes('99acres')) return '99acres';
  if (s.includes('magicbricks')) return 'MagicBricks';
  if (s.includes('housing')) return 'HousingCom';
  if (s.includes('nobroker')) return 'NoBroker';
  if (s.includes('justdial')) return 'JustDial';
  if (s.includes('meta')) return 'MetaLeadAds';
  if (s.includes('gmail')) return 'Gmail';
  if (s.includes('custom') || s === 'generic') return 'CustomWebhooks';
  return source.trim() || 'CustomWebhooks';
}

async function ensureConversationForContact(
  db: SupabaseClient,
  accountId: string,
  contactId: string,
  auditUserId: string
): Promise<string | null> {
  const { data: existing, error: findErr } = await db
    .from('conversations')
    .select('id')
    .eq('account_id', accountId)
    .eq('contact_id', contactId)
    .order('created_at', { ascending: true })
    .limit(1);

  if (findErr) {
    console.warn('[ingest-lead] conversation lookup warning:', findErr.message);
    return null;
  }

  if (existing && existing.length > 0) {
    return existing[0].id as string;
  }

  const { data: inserted, error: insErr } = await db
    .from('conversations')
    .insert({
      account_id: accountId,
      user_id: auditUserId,
      contact_id: contactId,
    })
    .select('id')
    .single();

  if (insErr) {
    if (isUniqueViolation(insErr)) {
      const { data: raced } = await db
        .from('conversations')
        .select('id')
        .eq('account_id', accountId)
        .eq('contact_id', contactId)
        .order('created_at', { ascending: true })
        .limit(1);
      if (raced && raced.length > 0) {
        return raced[0].id as string;
      }
    }
    console.warn('[ingest-lead] conversation create warning:', insErr.message);
    return null;
  }

  return (inserted?.id as string) ?? null;
}

async function markPortalLeadReceived(
  db: SupabaseClient,
  accountId: string,
  portalKey: string
): Promise<void> {
  try {
    const { data: acc } = await db
      .from('accounts')
      .select('portal_connections')
      .eq('id', accountId)
      .maybeSingle();

    if (!acc) return;

    const currentConns =
      (acc.portal_connections as Record<string, Record<string, unknown>>) || {};
    const existingEntry = currentConns[portalKey] || {};
    const now = new Date().toISOString();

    const updatedConns = {
      ...currentConns,
      [portalKey]: {
        ...existingEntry,
        connected: true,
        connected_at: existingEntry.connected_at || now,
        test_lead_received: true,
        last_lead_at: now,
      },
    };

    await db
      .from('accounts')
      .update({ portal_connections: updatedConns })
      .eq('id', accountId);
  } catch (err) {
    console.warn('[ingest-lead] portal_connections update warning:', err);
  }
}

/**
 * Shared ingestion pipeline for portal webhooks, inbound email leads,
 * and Meta Lead Ads:
 * 1. Dedupe & create/match contact
 * 2. Upsert `lead_details`
 * 3. Merge source tag safely
 * 4. Ensure an open conversation exists (unassigned pool)
 * 5. Mark `accounts.portal_connections` connected + `test_lead_received`
 * 6. Trigger `new_contact_created` automations / lead routing for new leads
 */
export async function ingestPortalLead(args: {
  db: SupabaseClient;
  accountId: string;
  lead: NormalizedPortalLead;
  portalConnectionKey?: string;
}): Promise<IngestPortalLeadResult> {
  const { db, accountId, lead } = args;
  const auditUserId = await resolveAuditUserId(db, accountId);

  const { id: contactId, created } = await findOrCreateContact(
    db,
    accountId,
    auditUserId,
    {
      phone: lead.phone,
      name: lead.name || undefined,
      email: lead.email || undefined,
    }
  );

  const leadDetailsUpdates: Record<string, unknown> = {
    account_id: accountId,
    contact_id: contactId,
    source: lead.source,
  };
  if (lead.budget_min !== undefined && lead.budget_min !== null) {
    leadDetailsUpdates.budget_min = lead.budget_min;
  }
  if (lead.budget_max !== undefined && lead.budget_max !== null) {
    leadDetailsUpdates.budget_max = lead.budget_max;
  }
  if (lead.location_preference) {
    leadDetailsUpdates.location_preference = lead.location_preference;
  }
  if (lead.property_type) {
    leadDetailsUpdates.property_type = lead.property_type;
  }
  if (lead.configuration) {
    leadDetailsUpdates.configuration_preference = [lead.configuration];
  }

  const { error: ldErr } = await db
    .from('lead_details')
    .upsert(leadDetailsUpdates, {
      onConflict: 'contact_id',
      ignoreDuplicates: false,
    });
  if (ldErr) {
    console.warn('[ingest-lead] lead_details upsert warning:', ldErr.message);
  }

  if (lead.source) {
    if (created) {
      await setContactTags(db, accountId, auditUserId, contactId, [
        lead.source,
      ]);
    } else {
      const { data: currentTags } = await db
        .from('contact_tags')
        .select('tags(name)')
        .eq('contact_id', contactId);

      const existingTagNames = (currentTags || [])
        .map((t) => (t.tags as unknown as { name: string })?.name)
        .filter(Boolean);

      if (!existingTagNames.includes(lead.source)) {
        await setContactTags(db, accountId, auditUserId, contactId, [
          ...existingTagNames,
          lead.source,
        ]);
      }
    }
  }

  const conversationId = await ensureConversationForContact(
    db,
    accountId,
    contactId,
    auditUserId
  );

  const connectionKey =
    args.portalConnectionKey || resolvePortalConnectionKey(lead.source);
  await markPortalLeadReceived(db, accountId, connectionKey);

  if (created) {
    await runAutomationsForTrigger({
      accountId,
      triggerType: 'new_contact_created',
      contactId,
      context: {
        conversation_id: conversationId ?? undefined,
      },
    }).catch((err) =>
      console.warn('[ingest-lead] automation dispatch warning:', err)
    );
  }

  return {
    contactId,
    conversationId,
    created,
    source: lead.source,
  };
}
