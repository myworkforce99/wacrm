import type { SupabaseClient } from '@supabase/supabase-js';
import { sendPushToUser } from '@/lib/push';
import { propertyQrRefCode } from '@/lib/properties/qr';
import { addContactTagAndDispatch } from '@/lib/contacts/tag-events';

export interface WhatsAppReferral {
  source_url?: string;
  source_id?: string;
  source_type?: string;
  headline?: string;
  body?: string;
  ctwa_clid?: string;
}

/**
 * Persist Meta Click-to-WhatsApp Ad (CTWA) referral attribution onto
 * `lead_details` when present on an inbound webhook message. Sets `source`
 * to `'Meta CTWA'` only when unset so manual/portal attributions aren't
 * clobbered. Best-effort — never throws.
 */
export async function captureCtwaReferral(args: {
  db: SupabaseClient;
  accountId: string;
  contactId: string;
  referral?: WhatsAppReferral | null;
}): Promise<void> {
  const { db, accountId, contactId, referral } = args;
  if (!referral) return;

  try {
    const { data: existing } = await db
      .from('lead_details')
      .select('id, source, ad_attribution')
      .eq('contact_id', contactId)
      .maybeSingle();

    const attribution = {
      ...(typeof existing?.ad_attribution === 'object' &&
      existing.ad_attribution !== null
        ? (existing.ad_attribution as Record<string, unknown>)
        : {}),
      ...(referral.ctwa_clid ? { ctwa_clid: referral.ctwa_clid } : {}),
      ...(referral.source_id ? { source_id: referral.source_id } : {}),
      ...(referral.source_type ? { source_type: referral.source_type } : {}),
      ...(referral.source_url ? { source_url: referral.source_url } : {}),
      ...(referral.headline ? { headline: referral.headline } : {}),
      ...(referral.body ? { body: referral.body } : {}),
      captured_at: new Date().toISOString(),
    };

    const existingSource =
      typeof existing?.source === 'string' && existing.source.trim()
        ? existing.source.trim()
        : null;

    await db.from('lead_details').upsert(
      {
        account_id: accountId,
        contact_id: contactId,
        source: existingSource ?? 'Meta CTWA',
        ad_attribution: attribution,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'contact_id' }
    );
  } catch (err) {
    console.warn('[inbound-re-hooks] CTWA referral capture warning:', err);
  }
}

export async function capturePropertyQrReferral(args: {
  db: SupabaseClient;
  accountId: string;
  contactId: string;
  conversationId?: string | null;
  inboundText?: string | null;
  fallbackUserId?: string | null;
}): Promise<{
  attributed: boolean;
  propertyId?: string;
  propertyTitle?: string;
}> {
  const { db, accountId, contactId, conversationId, inboundText } = args;
  const match = (inboundText ?? '').match(/REF:\s*(?:PROP-)?([A-Z0-9]{6,12})/i);
  if (!match?.[1]) return { attributed: false };

  const prefix = match[1].toUpperCase();
  try {
    const { data: props } = await db
      .from('properties')
      .select('id, title, location')
      .eq('account_id', accountId)
      .limit(500);

    const matched = (
      (props ?? []) as Array<{
        id: string;
        title: string;
        location?: string | null;
      }>
    ).find((p) => {
      const code = propertyQrRefCode(p.id).replace(/^PROP-/, '');
      const rawPrefix = p.id
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, prefix.length)
        .toUpperCase();
      return code === prefix || rawPrefix === prefix;
    });

    if (!matched) return { attributed: false };
    const qrRef = propertyQrRefCode(matched.id);

    const { data: existing } = await db
      .from('lead_details')
      .select('id, source, ad_attribution')
      .eq('contact_id', contactId)
      .maybeSingle();

    const existingSource =
      typeof existing?.source === 'string' && existing.source.trim()
        ? existing.source.trim()
        : null;

    const attribution = {
      ...(typeof existing?.ad_attribution === 'object' &&
      existing.ad_attribution !== null
        ? (existing.ad_attribution as Record<string, unknown>)
        : {}),
      qr_ref: qrRef,
      qr_property_id: matched.id,
      qr_property_title: matched.title,
      qr_captured_at: new Date().toISOString(),
    };

    await db.from('lead_details').upsert(
      {
        account_id: accountId,
        contact_id: contactId,
        source: existingSource ?? 'Hoarding / QR',
        ad_attribution: attribution,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'contact_id' }
    );

    try {
      const { data: existingTag } = await db
        .from('tags')
        .select('id')
        .eq('account_id', accountId)
        .eq('name', 'Hoarding / QR')
        .maybeSingle();

      let tagId = (existingTag?.id as string | undefined) ?? null;
      if (!tagId) {
        const { data: createdTag } = await db
          .from('tags')
          .insert({
            account_id: accountId,
            name: 'Hoarding / QR',
            color: '#8b5cf6',
          })
          .select('id')
          .single();
        tagId = (createdTag?.id as string | undefined) ?? null;
      }

      if (tagId) {
        await addContactTagAndDispatch({
          db,
          accountId,
          contactId,
          tagId,
          context: conversationId
            ? { conversation_id: conversationId }
            : undefined,
        });
      }
    } catch (tagErr) {
      console.warn('[inbound-re-hooks] QR tag attach warning:', tagErr);
    }

    try {
      let noteUserId = args.fallbackUserId ?? null;
      if (!noteUserId) {
        const { data: acct } = await db
          .from('accounts')
          .select('owner_user_id')
          .eq('id', accountId)
          .maybeSingle();
        noteUserId = (acct?.owner_user_id as string | undefined) ?? null;
      }
      if (noteUserId) {
        const noteText = `[Hoarding / QR] Scanned QR for ${matched.title}${matched.location ? ` (${matched.location})` : ''} [REF:${qrRef}]`;
        const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const { data: recentNote } = await db
          .from('contact_notes')
          .select('id')
          .eq('contact_id', contactId)
          .eq('note_text', noteText)
          .gte('created_at', cutoff)
          .maybeSingle();

        if (!recentNote) {
          await db.from('contact_notes').insert({
            account_id: accountId,
            contact_id: contactId,
            user_id: noteUserId,
            note_text: noteText,
          });
        }
      }
    } catch (noteErr) {
      console.warn('[inbound-re-hooks] QR contact_notes warning:', noteErr);
    }

    return {
      attributed: true,
      propertyId: matched.id,
      propertyTitle: matched.title,
    };
  } catch (err) {
    console.warn('[inbound-re-hooks] QR referral capture warning:', err);
    return { attributed: false };
  }
}

export function parseVisitReplyIntent(args: {
  inboundText?: string | null;
  interactiveReplyId?: string | null;
}): { action: 'confirm' | 'reschedule'; visitId?: string } | null {
  const replyId = args.interactiveReplyId?.trim() ?? '';
  if (replyId.startsWith('visit_confirm:')) {
    return {
      action: 'confirm',
      visitId: replyId.slice('visit_confirm:'.length),
    };
  }
  if (replyId.startsWith('visit_reschedule:')) {
    return {
      action: 'reschedule',
      visitId: replyId.slice('visit_reschedule:'.length),
    };
  }

  const trimmed = (args.inboundText ?? '').trim();
  if (/^(confirm|confirmed|confirm visit)$/i.test(trimmed)) {
    return { action: 'confirm' };
  }
  if (/^(reschedule|reschedule visit)$/i.test(trimmed)) {
    return { action: 'reschedule' };
  }
  return null;
}

/**
 * Closed-loop site visit confirmation/reschedule handler:
 * When a buyer replies `CONFIRM` / `RESCHEDULE` (or taps a matching
 * interactive button), updates the next upcoming visit for that contact
 * and notifies the assigned agent. Best-effort — never throws.
 */
export async function handleSiteVisitInboundReply(args: {
  db: SupabaseClient;
  accountId: string;
  contactId: string;
  contactName: string;
  conversationId: string;
  assignedAgentId?: string | null;
  inboundText?: string | null;
  interactiveReplyId?: string | null;
}): Promise<{ updated: boolean; newStatus?: 'confirmed' | 'rescheduled' }> {
  const intent = parseVisitReplyIntent({
    inboundText: args.inboundText,
    interactiveReplyId: args.interactiveReplyId,
  });
  if (!intent) return { updated: false };

  try {
    const windowStart = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const targetStatuses =
      intent.action === 'confirm' ? ['pending'] : ['pending', 'confirmed'];

    let query = args.db
      .from('site_visits')
      .select(
        'id, status, scheduled_at, assigned_agent_id, property:properties(title)'
      )
      .eq('account_id', args.accountId)
      .eq('contact_id', args.contactId)
      .in('status', targetStatuses)
      .gte('scheduled_at', windowStart)
      .order('scheduled_at', { ascending: true })
      .limit(1);

    if (intent.visitId) {
      query = args.db
        .from('site_visits')
        .select(
          'id, status, scheduled_at, assigned_agent_id, property:properties(title)'
        )
        .eq('account_id', args.accountId)
        .eq('contact_id', args.contactId)
        .eq('id', intent.visitId)
        .in('status', targetStatuses)
        .limit(1);
    }

    const { data: visits } = await query;
    const visit = Array.isArray(visits) ? visits[0] : null;
    if (!visit) return { updated: false };

    const newStatus = intent.action === 'confirm' ? 'confirmed' : 'rescheduled';

    const { error: updErr } = await args.db
      .from('site_visits')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', visit.id);

    if (updErr) return { updated: false };

    const recipientUserId =
      (visit.assigned_agent_id as string | null) ??
      args.assignedAgentId ??
      null;
    const propRel = Array.isArray(visit.property)
      ? visit.property[0]
      : visit.property;
    const propertyTitle =
      (propRel?.title as string | undefined) || 'scheduled property';

    if (recipientUserId) {
      const title =
        newStatus === 'confirmed'
          ? `${args.contactName} confirmed site visit`
          : `${args.contactName} requested visit reschedule`;
      const body = `Visit for ${propertyTitle} marked as ${newStatus} via WhatsApp reply.`;

      await args.db.from('notifications').insert({
        account_id: args.accountId,
        user_id: recipientUserId,
        type: 'visit_outcome',
        conversation_id: args.conversationId,
        contact_id: args.contactId,
        title,
        body,
      });

      await sendPushToUser(recipientUserId, {
        title,
        body,
        url: '/site-visits',
      });
    }

    return { updated: true, newStatus };
  } catch (err) {
    console.warn('[inbound-re-hooks] visit reply update warning:', err);
    return { updated: false };
  }
}
