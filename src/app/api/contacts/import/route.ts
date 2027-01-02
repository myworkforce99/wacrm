import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { normalizeKey } from '@/lib/contacts/dedupe';
import { parseInternationalPhone } from '@/lib/whatsapp/phone-utils';
import { resolveRoundRobinAgent } from '@/lib/routing/round-robin';
import { runAutomationsForTrigger } from '@/lib/automations/engine';
import { dispatchConversationAssigned } from '@/lib/automations/assignment-events';

interface ImportRow {
  name?: string | null;
  phone?: string;
  email?: string | null;
  company?: string | null;
  source?: string | null;
  budget_min?: number | null;
  budget_max?: number | null;
  location?: string | null;
  bhk_config?: string | null;
  property_type?: string | null;
  intent?: string | null;
  stage?: string | null;
  notes?: string | null;
}

export async function POST(request: Request) {
  try {
    const account = await requireRole('admin');
    const url = new URL(request.url);
    const autoRoute = url.searchParams.get('auto_route') === 'true';

    const body = await request.json().catch(() => null);
    if (!Array.isArray(body)) {
      return NextResponse.json(
        { error: 'Invalid request body' },
        { status: 400 }
      );
    }

    const supabase = account.supabase;

    let created = 0;
    let skipped = 0;
    let errors = 0;

    // Validate international E.164 phones and deduplicate within payload.
    const uniqueRows = new Map<string, ImportRow & { phone: string }>();
    for (const raw of body as ImportRow[]) {
      if (!raw || !raw.phone) {
        skipped++;
        continue;
      }
      const normalizedE164 = parseInternationalPhone(String(raw.phone));
      if (!normalizedE164) {
        errors++;
        continue;
      }
      const norm = normalizeKey(normalizedE164);
      if (!norm) {
        errors++;
        continue;
      }
      if (!uniqueRows.has(norm)) {
        uniqueRows.set(norm, { ...raw, phone: normalizedE164 });
      } else {
        skipped++;
      }
    }

    const rowsToProcess = Array.from(uniqueRows.values());
    if (rowsToProcess.length === 0) {
      return NextResponse.json({ success: true, created, skipped, errors });
    }

    // Check existing contacts in the database to prevent duplicate key errors.
    const normalizedKeys = rowsToProcess
      .map((r) => normalizeKey(r.phone))
      .filter((k): k is string => Boolean(k));

    const { data: existingContacts, error: queryError } = await supabase
      .from('contacts')
      .select('id, phone_normalized')
      .eq('account_id', account.accountId)
      .in('phone_normalized', normalizedKeys);

    if (queryError) {
      console.error('Error checking existing contacts:', queryError);
      return NextResponse.json(
        { error: 'Failed to verify existing contacts' },
        { status: 500 }
      );
    }

    const existingPhoneSet = new Set(
      (existingContacts || []).map(
        (c: { phone_normalized: string }) => c.phone_normalized
      )
    );

    const rowsToInsert = rowsToProcess.filter(
      (row) => !existingPhoneSet.has(normalizeKey(row.phone))
    );
    skipped += rowsToProcess.length - rowsToInsert.length;

    let insertedContacts: { id: string; phone_normalized: string }[] = [];
    if (rowsToInsert.length > 0) {
      const contactsPayload = rowsToInsert.map((row) => ({
        account_id: account.accountId,
        user_id: account.userId,
        name: row.name || null,
        phone: row.phone,
        email: row.email || null,
        ...(row.company ? { company: row.company } : {}),
      }));

      const { data, error: contactError } = await supabase
        .from('contacts')
        .insert(contactsPayload)
        .select('id, phone_normalized');

      if (contactError) {
        console.error('Batch insert error:', contactError);
        return NextResponse.json(
          { error: 'Failed to insert contacts' },
          { status: 500 }
        );
      }
      insertedContacts = data || [];
    }

    created = insertedContacts.length;

    if (created > 0 && insertedContacts.length > 0) {
      const insertedMap = new Map(
        insertedContacts.map((c: { phone_normalized: string; id: string }) => [
          c.phone_normalized,
          c.id,
        ])
      );

      // Build stage name -> stage id lookup if any CSV rows specify `stage`.
      const hasStageValues = rowsToInsert.some((r) => Boolean(r.stage?.trim()));
      const stageIdByName = new Map<string, string>();
      if (hasStageValues) {
        const stagesTable = supabase.from('pipeline_stages');
        if (stagesTable && typeof stagesTable.select === 'function') {
          const { data: stages } = await stagesTable
            .select('id, name, pipelines!inner(account_id)')
            .eq('pipelines.account_id', account.accountId);
          for (const st of stages ?? []) {
            if (st.name) {
              stageIdByName.set(String(st.name).trim().toLowerCase(), st.id);
            }
          }
        }
      }

      const ldPayload = [];
      const notesPayload = [];
      const stageUpdates: { contactId: string; stageId: string }[] = [];

      for (const row of rowsToInsert) {
        const norm = normalizeKey(row.phone);
        const contactId = insertedMap.get(norm);
        if (!contactId) continue;

        if (
          row.source ||
          row.budget_min ||
          row.budget_max ||
          row.location ||
          row.bhk_config ||
          row.property_type ||
          row.intent
        ) {
          ldPayload.push({
            account_id: account.accountId,
            contact_id: contactId,
            budget_min: row.budget_min || null,
            budget_max: row.budget_max || null,
            location_preference: row.location || null,
            property_type: row.property_type || null,
            configuration_preference: row.bhk_config ? [row.bhk_config] : null,
            intent: row.intent || null,
            source: row.source || null,
          });
        }

        if (row.stage?.trim()) {
          const matchedStageId = stageIdByName.get(
            row.stage.trim().toLowerCase()
          );
          if (matchedStageId) {
            stageUpdates.push({ contactId, stageId: matchedStageId });
          }
        }

        if (row.notes) {
          notesPayload.push({
            account_id: account.accountId,
            contact_id: contactId,
            user_id: account.userId,
            note_text: row.notes,
          });
        }
      }

      if (ldPayload.length > 0) {
        const { error: ldError } = await supabase
          .from('lead_details')
          .upsert(ldPayload, { onConflict: 'contact_id' });

        if (ldError) {
          console.error('Lead details insert error:', ldError);
          errors += ldPayload.length;
        }
      }

      if (notesPayload.length > 0) {
        const { error: notesError } = await supabase
          .from('contact_notes')
          .insert(notesPayload);

        if (notesError) {
          console.error('Contact notes insert error:', notesError);
          errors += notesPayload.length;
        }
      }

      if (stageUpdates.length > 0) {
        const dealsTable = supabase.from('deals');
        if (dealsTable && typeof dealsTable.update === 'function') {
          for (const su of stageUpdates) {
            await dealsTable
              .update({ stage_id: su.stageId })
              .eq('account_id', account.accountId)
              .eq('contact_id', su.contactId);
          }
        }
      }

      if (autoRoute) {
        for (const inserted of insertedContacts) {
          const agentId = await resolveRoundRobinAgent(supabase, {
            accountId: account.accountId,
            contactId: inserted.id,
          });
          let convId: string | undefined;
          if (agentId) {
            const { data: createdConv } = await supabase
              .from('conversations')
              .insert({
                account_id: account.accountId,
                user_id: account.userId,
                contact_id: inserted.id,
                assigned_agent_id: agentId,
                status: 'open',
              })
              .select('id')
              .maybeSingle();
            convId = createdConv?.id as string | undefined;
          }
          if (agentId && convId) {
            await dispatchConversationAssigned({
              accountId: account.accountId,
              contactId: inserted.id,
              conversationId: convId,
              previousAgentId: null,
              nextAgentId: agentId,
            });
          }
          await runAutomationsForTrigger({
            accountId: account.accountId,
            triggerType: 'new_contact_created',
            contactId: inserted.id,
            context: convId ? { conversation_id: convId } : {},
          }).catch(() => undefined);
        }
      }
    }

    return NextResponse.json({ success: true, created, skipped, errors });
  } catch (error) {
    return toErrorResponse(error);
  }
}
