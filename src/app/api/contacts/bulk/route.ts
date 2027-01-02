import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { isUniqueViolation } from '@/lib/contacts/dedupe';
import { addContactTagAndDispatch } from '@/lib/contacts/tag-events';
import { dispatchConversationAssigned } from '@/lib/automations/assignment-events';
import { resolveRoundRobinAgent } from '@/lib/routing/round-robin';

export async function POST(request: Request) {
  try {
    const account = await requireRole('admin');

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }
    const { action, target_agent_id, round_robin, contact_ids, tag_ids } =
      body as {
        action?: string;
        target_agent_id?: string;
        round_robin?: boolean;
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
    // or auto-distribute via resolveRoundRobinAgent.
    // ----------------------------------------------------------------
    if (action === 'reassign') {
      const useRoundRobin = round_robin === true;
      if (!useRoundRobin && !target_agent_id) {
        return NextResponse.json(
          { error: 'target_agent_id is required for reassign action' },
          { status: 400 }
        );
      }

      if (!useRoundRobin && target_agent_id) {
        const profilesQuery = supabase.from('profiles');
        if (profilesQuery && typeof profilesQuery.select === 'function') {
          const { data: targetMember } = await profilesQuery
            .select('user_id, account_role')
            .eq('account_id', account.accountId)
            .eq('user_id', target_agent_id)
            .maybeSingle();

          if (targetMember && targetMember.account_role === 'viewer') {
            return NextResponse.json(
              { error: 'Cannot assign leads to a view-only member' },
              { status: 400 }
            );
          }
          if (targetMember === null) {
            // Confirm only if profiles query actually ran against DB
            const { count: profCount } = await profilesQuery
              .select('user_id', { count: 'exact', head: true })
              .eq('account_id', account.accountId);
            if ((profCount ?? 0) > 0) {
              return NextResponse.json(
                { error: 'Target agent is not a member of this workspace' },
                { status: 400 }
              );
            }
          }
        }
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

      const existingConvMap = new Map<string, string | null>();
      for (const c of convs ?? []) {
        existingConvMap.set(
          c.contact_id as string,
          (c.assigned_agent_id as string | null) ?? null
        );
      }

      if (!useRoundRobin && target_agent_id) {
        const existingIds = Array.from(existingConvMap.keys());
        if (existingIds.length > 0) {
          const { error: updateError } = await supabase
            .from('conversations')
            .update({ assigned_agent_id: target_agent_id })
            .eq('account_id', account.accountId)
            .in('contact_id', existingIds);

          if (updateError) {
            return NextResponse.json(
              { error: updateError.message },
              { status: 500 }
            );
          }
        }

        const unthreadedContactIds = validContactIds.filter(
          (cid) => !existingConvMap.has(cid)
        );
        const createdConvs: {
          contact_id: string;
          assigned_agent_id: string | null;
        }[] = [];

        for (const contactId of unthreadedContactIds) {
          const { error: insErr } = await supabase
            .from('conversations')
            .insert({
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

          await dispatchConversationAssigned({
            accountId: account.accountId,
            contactId: conv.contact_id,
            previousAgentId: conv.assigned_agent_id,
            nextAgentId: target_agent_id,
          });
        }

        return NextResponse.json({
          success: true,
          updated: validContactIds.length,
        });
      }

      // Round-robin distribution across selected contacts
      let assignedCount = 0;
      for (const contactId of validContactIds) {
        const pickedAgent = await resolveRoundRobinAgent(supabase, {
          accountId: account.accountId,
          contactId,
        });
        if (!pickedAgent) continue;

        const prevAgent = existingConvMap.get(contactId) ?? null;
        if (existingConvMap.has(contactId)) {
          const { error: updErr } = await supabase
            .from('conversations')
            .update({ assigned_agent_id: pickedAgent })
            .eq('account_id', account.accountId)
            .eq('contact_id', contactId);
          if (updErr) continue;
        } else {
          const { error: insErr } = await supabase
            .from('conversations')
            .insert({
              account_id: account.accountId,
              user_id: account.userId,
              contact_id: contactId,
              assigned_agent_id: pickedAgent,
              status: 'open',
            });
          if (insErr) continue;
        }

        assignedCount++;
        const { data: recent } = await supabase
          .from('assignment_history')
          .select('id')
          .eq('contact_id', contactId)
          .eq('to_agent_id', pickedAgent)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (recent) {
          await supabase
            .from('assignment_history')
            .update({ reason: 'auto_round_robin' })
            .eq('id', recent.id);
        } else {
          await supabase.from('assignment_history').insert({
            account_id: account.accountId,
            contact_id: contactId,
            from_agent_id: prevAgent,
            to_agent_id: pickedAgent,
            actor_id: account.userId,
            reason: 'auto_round_robin',
          });
        }

        await dispatchConversationAssigned({
          accountId: account.accountId,
          contactId,
          previousAgentId: prevAgent,
          nextAgentId: pickedAgent,
        });
      }

      if (assignedCount === 0) {
        return NextResponse.json(
          { error: 'No available agents found to auto-assign leads' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        updated: assignedCount,
      });
    }

    // ----------------------------------------------------------------
    // close — bulk close open conversations for the given contacts
    // (`conversations.status` CHECK permits 'open' | 'pending' | 'closed').
    // ----------------------------------------------------------------
    if (action === 'close') {
      const { error: closeError, count } = await supabase
        .from('conversations')
        .update(
          { status: 'closed', updated_at: new Date().toISOString() },
          { count: 'exact' }
        )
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
    // tag — bulk add tags via addContactTagAndDispatch so tag_added
    // automations execute reliably.
    // ----------------------------------------------------------------
    if (action === 'tag') {
      if (!Array.isArray(tag_ids) || tag_ids.length === 0) {
        return NextResponse.json(
          { error: 'tag_ids array is required for tag action' },
          { status: 400 }
        );
      }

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

      const validTagIds = (validTags || []).map((t) => t.id as string);
      if (validTagIds.length === 0) {
        return NextResponse.json(
          { error: 'No valid tags found for this account' },
          { status: 400 }
        );
      }

      for (const contactId of validContactIds) {
        for (const tagId of validTagIds) {
          await addContactTagAndDispatch({
            db: supabase,
            accountId: account.accountId,
            contactId,
            tagId,
          });
        }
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
