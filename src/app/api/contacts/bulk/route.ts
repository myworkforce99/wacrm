import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { isUniqueViolation } from '@/lib/contacts/dedupe';

export async function POST(request: Request) {
  try {
    const account = await requireRole('admin');

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }
    const { action, target_agent_id, contact_ids, tag_ids } = body as {
      action?: string;
      target_agent_id?: string;
      contact_ids?: string[];
      tag_ids?: string[];
    };

    const validActions = ['reassign', 'close', 'tag'];
    if (
      !action ||
      !validActions.includes(action) ||
      !Array.isArray(contact_ids) ||
      contact_ids.length === 0
    ) {
      return NextResponse.json(
        {
          error: `Invalid request. action must be one of: ${validActions.join(', ')}`,
        },
        { status: 400 }
      );
    }

    const supabase = account.supabase;

    // Scope-check: ensure all contact_ids belong to this workspace.
    const { data: validContacts, error: validContactsErr } = await supabase
      .from('contacts')
      .select('id')
      .eq('account_id', account.accountId)
      .in('id', contact_ids);

    if (validContactsErr) {
      return NextResponse.json(
        { error: validContactsErr.message },
        { status: 500 }
      );
    }

    const validContactIds = (validContacts ?? []).map((c) => c.id as string);
    if (validContactIds.length === 0) {
      return NextResponse.json(
        { error: 'No matching contacts found in this workspace' },
        { status: 404 }
      );
    }

    // ----------------------------------------------------------------
    // reassign — bulk move conversations (creating an open thread when
    // an imported/manual contact does not yet have one) to target agent
    // ----------------------------------------------------------------
    if (action === 'reassign') {
      if (!target_agent_id) {
        return NextResponse.json(
          { error: 'target_agent_id is required for reassign action' },
          { status: 400 }
        );
      }

      const { data: convs, error: convsError } = await supabase
        .from('conversations')
        .select('contact_id, assigned_agent_id')
        .eq('account_id', account.accountId)
        .in('contact_id', validContactIds);

      if (convsError) {
        return NextResponse.json(
          { error: convsError.message },
          { status: 500 }
        );
      }

      const existingConvContactIds = new Set(
        (convs ?? []).map((c) => c.contact_id as string)
      );

      if (existingConvContactIds.size > 0) {
        const { error: updateError } = await supabase
          .from('conversations')
          .update({ assigned_agent_id: target_agent_id })
          .eq('account_id', account.accountId)
          .in('contact_id', Array.from(existingConvContactIds));

        if (updateError) {
          return NextResponse.json(
            { error: updateError.message },
            { status: 500 }
          );
        }
      }

      const unthreadedContactIds = validContactIds.filter(
        (cid) => !existingConvContactIds.has(cid)
      );
      const createdConvs: {
        contact_id: string;
        assigned_agent_id: string | null;
      }[] = [];

      for (const contactId of unthreadedContactIds) {
        const { error: insErr } = await supabase.from('conversations').insert({
          account_id: account.accountId,
          user_id: account.userId,
          contact_id: contactId,
          assigned_agent_id: target_agent_id,
          status: 'open',
        });

        if (insErr) {
          if (isUniqueViolation(insErr)) {
            await supabase
              .from('conversations')
              .update({ assigned_agent_id: target_agent_id })
              .eq('account_id', account.accountId)
              .eq('contact_id', contactId);
          } else {
            return NextResponse.json(
              { error: insErr.message },
              { status: 500 }
            );
          }
        }
        createdConvs.push({
          contact_id: contactId,
          assigned_agent_id: null,
        });
      }

      // The trigger_log_assignment DB trigger automatically inserts an audit row
      // for every conversation assignment. Enrich the trigger-created row with
      // the descriptive reason 'bulk_reassign' rather than inserting a duplicate row.
      for (const conv of [...(convs || []), ...createdConvs]) {
        const { data: recent } = await supabase
          .from('assignment_history')
          .select('id')
          .eq('contact_id', conv.contact_id)
          .eq('to_agent_id', target_agent_id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (recent) {
          await supabase
            .from('assignment_history')
            .update({ reason: 'bulk_reassign' })
            .eq('id', recent.id);
        } else {
          await supabase.from('assignment_history').insert({
            account_id: account.accountId,
            contact_id: conv.contact_id,
            from_agent_id: conv.assigned_agent_id,
            to_agent_id: target_agent_id,
            actor_id: account.userId,
            reason: 'bulk_reassign',
          });
        }
      }

      return NextResponse.json({
        success: true,
        updated: validContactIds.length,
      });
    }

    // ----------------------------------------------------------------
    // close — bulk resolve open conversations for the given contacts
    // ----------------------------------------------------------------
    if (action === 'close') {
      const { error: closeError, count } = await supabase
        .from('conversations')
        .update({ status: 'resolved' })
        .eq('account_id', account.accountId)
        .in('contact_id', validContactIds)
        .eq('status', 'open');

      if (closeError) {
        return NextResponse.json(
          { error: closeError.message },
          { status: 500 }
        );
      }

      return NextResponse.json({ success: true, updated: count ?? 0 });
    }

    // ----------------------------------------------------------------
    // tag — bulk add tags to contacts
    // ----------------------------------------------------------------
    if (action === 'tag') {
      if (!Array.isArray(tag_ids) || tag_ids.length === 0) {
        return NextResponse.json(
          { error: 'tag_ids array is required for tag action' },
          { status: 400 }
        );
      }

      // Scope-check: only tags owned by this account may be applied.
      const { data: validTags, error: tagVerifyErr } = await supabase
        .from('tags')
        .select('id')
        .eq('account_id', account.accountId)
        .in('id', tag_ids);

      if (tagVerifyErr) {
        return NextResponse.json(
          { error: tagVerifyErr.message },
          { status: 500 }
        );
      }

      const validTagIds = (validTags || []).map((t) => t.id);
      if (validTagIds.length === 0) {
        return NextResponse.json(
          { error: 'No valid tags found for this account' },
          { status: 400 }
        );
      }

      const tagRows = validContactIds.flatMap((contactId: string) =>
        validTagIds.map((tagId: string) => ({
          contact_id: contactId,
          tag_id: tagId,
        }))
      );

      const { error: tagErr } = await supabase
        .from('contact_tags')
        .upsert(tagRows, {
          onConflict: 'contact_id,tag_id',
          ignoreDuplicates: true,
        });

      if (tagErr) {
        return NextResponse.json({ error: tagErr.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        updated: validContactIds.length,
      });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
