import type { SupabaseClient } from '@supabase/supabase-js';
import {
  findOrCreateContact,
  resolveAuditUserId,
  setContactTags,
} from '@/lib/api/v1/contacts';
import { isUniqueViolation } from '@/lib/contacts/dedupe';
import { runAutomationsForTrigger } from '@/lib/automations/engine';
import { dispatchConversationAssigned } from '@/lib/automations/assignment-events';
import { dispatchWebhookEvent } from '@/lib/webhooks/deliver';
import { resolveRoundRobinAgent } from '@/lib/routing/round-robin';
import type { NormalizedPortalLead } from '@/lib/schemas/portal-lead';

export interface IngestPortalLeadResult {
  contactId: string;
  conversationId: string | null;
  created: boolean;
  source: string;
  assignedAgentId?: string | null;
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

export async function ensureConversationForContact(
  db: SupabaseClient,
  accountId: string,
  contactId: string,
  auditUserId: string
): Promise<{ id: string; assigned_agent_id: string | null } | null> {
  const { data: existing, error: findErr } = await db
    .from('conversations')
    .select('id, assigned_agent_id')
    .eq('account_id', accountId)
    .eq('contact_id', contactId)
    .order('created_at', { ascending: true })
    .limit(1);

  if (findErr) {
    console.warn('[ingest-lead] conversation lookup warning:', findErr.message);
    return null;
  }

  if (existing && existing.length > 0) {
    return {
      id: existing[0].id as string,
      assigned_agent_id:
        (existing[0].assigned_agent_id as string | null) ?? null,
    };
  }

  const { data: inserted, error: insErr } = await db
    .from('conversations')
    .insert({
      account_id: accountId,
      user_id: auditUserId,
      contact_id: contactId,
    })
    .select('id, assigned_agent_id')
    .single();

  if (insErr) {
    if (isUniqueViolation(insErr)) {
      const { data: raced } = await db
        .from('conversations')
        .select('id, assigned_agent_id')
        .eq('account_id', accountId)
        .eq('contact_id', contactId)
        .order('created_at', { ascending: true })
        .limit(1);
      if (raced && raced.length > 0) {
        return {
          id: raced[0].id as string,
          assigned_agent_id:
            (raced[0].assigned_agent_id as string | null) ?? null,
        };
      }
    }
    console.warn('[ingest-lead] conversation create warning:', insErr.message);
    return null;
  }

  if (!inserted?.id) return null;
  return {
    id: inserted.id as string,
    assigned_agent_id: (inserted.assigned_agent_id as string | null) ?? null,
  };
}

async function markPortalLeadReceived(
  db: SupabaseClient,
  accountId: string,
  portalKey: string,
  markConnected: boolean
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
        ...(markConnected
          ? {
              connected: true,
              connected_at: existingEntry.connected_at || now,
            }
          : {}),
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

async function recordPortalInquiryNote(args: {
  db: SupabaseClient;
  accountId: string;
  contactId: string;
  auditUserId: string;
  lead: NormalizedPortalLead;
}): Promise<void> {
  const { db, accountId, contactId, auditUserId, lead } = args;
  const parts: string[] = [];
  if (lead.project_name?.trim()) {
    parts.push(`Project: ${lead.project_name.trim()}`);
  }
  if (lead.notes?.trim()) {
    parts.push(`Inquiry: ${lead.notes.trim()}`);
  }
  if (parts.length === 0) return;

  try {
    const noteTable = db.from('contact_notes');
    if (noteTable && typeof noteTable.insert === 'function') {
      await noteTable.insert({
        account_id: accountId,
        contact_id: contactId,
        user_id: auditUserId,
        note_text: `[${lead.source}] ${parts.join(' · ')}`,
      });
    }
  } catch (err) {
    console.warn('[ingest-lead] contact_notes insert warning:', err);
  }
}

export async function autoRouteIfConfigured(args: {
  db: SupabaseClient;
  accountId: string;
  contactId: string;
  conversationId: string;
}): Promise<string | null> {
  const { db, accountId, contactId, conversationId } = args;
  try {
    let shouldRoute = false;

    const rulesQuery = db.from('lead_routing_rules');
    if (rulesQuery && typeof rulesQuery.select === 'function') {
      const { data: activeRules } = await rulesQuery
        .select('id')
        .eq('account_id', accountId)
        .eq('is_active', true)
        .limit(1);

      if (activeRules && activeRules.length > 0) {
        shouldRoute = true;
      }
    }

    if (!shouldRoute) {
      const accQuery = db.from('accounts');
      if (accQuery && typeof accQuery.select === 'function') {
        const { data: acc } = await accQuery
          .select('settings')
          .eq('id', accountId)
          .maybeSingle();
        const settings = acc?.settings as Record<string, unknown> | null;
        if (settings?.auto_round_robin_on_ingest === true) {
          shouldRoute = true;
        }
      }
    }

    if (!shouldRoute) return null;

    const agentId = await resolveRoundRobinAgent(db, { accountId, contactId });
    if (!agentId) return null;

    const { error: updErr } = await db
      .from('conversations')
      .update({ assigned_agent_id: agentId })
      .eq('id', conversationId)
      .eq('account_id', accountId)
      .is('assigned_agent_id', null);

    if (updErr) return null;

    const historyTable = db.from('assignment_history');
    if (historyTable && typeof historyTable.select === 'function') {
      const { data: recent } = await historyTable
        .select('id')
        .eq('contact_id', contactId)
        .eq('to_agent_id', agentId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (recent?.id) {
        await historyTable
          .update({ reason: 'auto_round_robin' })
          .eq('id', recent.id);
      }
    }

    return agentId;
  } catch (err) {
    console.warn('[ingest-lead] auto-route warning:', err);
    return null;
  }
}

/**
 * Shared ingestion pipeline for portal webhooks, inbound email leads,
 * and Meta Lead Ads:
 * 1. Dedupe & create/match contact
 * 2. Upsert `lead_details` & record `project_name`/`notes` in `contact_notes`
 * 3. Merge source tag safely
 * 4. Ensure an open conversation exists
 * 5. Mark `accounts.portal_connections` connected (unless `markConnected: false` for tests)
 * 6. Auto-route new leads when active `lead_routing_rules` exist, then fire `new_contact_created`
 */
export async function ingestPortalLead(args: {
  db: SupabaseClient;
  accountId: string;
  lead: NormalizedPortalLead;
  portalConnectionKey?: string;
  markConnected?: boolean;
}): Promise<IngestPortalLeadResult> {
  const { db, accountId, lead, markConnected = true } = args;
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

  await recordPortalInquiryNote({
    db,
    accountId,
    contactId,
    auditUserId,
    lead,
  });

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

  const conv = await ensureConversationForContact(
    db,
    accountId,
    contactId,
    auditUserId
  );
  const conversationId = conv?.id ?? null;

  const connectionKey =
    args.portalConnectionKey || resolvePortalConnectionKey(lead.source);
  await markPortalLeadReceived(db, accountId, connectionKey, markConnected);

  let assignedAgentId = conv?.assigned_agent_id ?? null;
  const wasUnassigned = !assignedAgentId;
  if (created && conversationId && !assignedAgentId) {
    assignedAgentId = await autoRouteIfConfigured({
      db,
      accountId,
      contactId,
      conversationId,
    });
  }

  if (wasUnassigned && assignedAgentId && conversationId) {
    await dispatchConversationAssigned({
      accountId,
      contactId,
      conversationId,
      previousAgentId: null,
      nextAgentId: assignedAgentId,
      vars: {
        name: lead.name || '',
        source: lead.source || '',
        project_name: lead.project_name || '',
        location: lead.location_preference || '',
      },
    });
  }

  if (created) {
    await runAutomationsForTrigger({
      accountId,
      triggerType: 'new_contact_created',
      contactId,
      context: {
        conversation_id: conversationId ?? undefined,
        vars: {
          name: lead.name || '',
          source: lead.source || '',
          project_name: lead.project_name || '',
          location: lead.location_preference || '',
        },
      },
    }).catch((err) =>
      console.warn('[ingest-lead] automation dispatch warning:', err)
    );

    void dispatchWebhookEvent(db, accountId, 'contact.created', {
      contact_id: contactId,
      conversation_id: conversationId,
      name: lead.name || null,
      phone: lead.phone,
      email: lead.email || null,
      source: lead.source,
      location_preference: lead.location_preference || null,
      configuration: lead.configuration || null,
      assigned_agent_id: assignedAgentId,
    }).catch(() => {});
  }

  return {
    contactId,
    conversationId,
    created,
    source: lead.source,
    assignedAgentId,
  };
}
