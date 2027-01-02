import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { canClaimLead, canManageLead } from '@/lib/auth/roles';
import { dispatchConversationAssigned } from '@/lib/automations/assignment-events';

/**
 * Notify workflow automations after an interactive Inbox claim or
 * reassignment updates `conversations.assigned_agent_id`.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, accountId, userId, role } = await requireRole('agent');
    const { id: conversationId } = await context.params;

    const body = (await request.json().catch(() => ({}))) as {
      previous_agent_id?: string | null;
      next_agent_id?: string | null;
    };

    const { data: conv, error } = await supabase
      .from('conversations')
      .select('id, contact_id, assigned_agent_id')
      .eq('id', conversationId)
      .eq('account_id', accountId)
      .maybeSingle();

    if (error || !conv) {
      return NextResponse.json(
        { error: 'Conversation not found' },
        { status: 404 }
      );
    }

    const currentAgent = (conv.assigned_agent_id as string | null) ?? null;
    const nextAgentId =
      typeof body.next_agent_id === 'string' && body.next_agent_id
        ? body.next_agent_id
        : currentAgent;

    if (!nextAgentId) {
      return NextResponse.json({ ok: true, skipped: true });
    }

    const allowed =
      canManageLead(role, currentAgent, userId) ||
      (nextAgentId === userId && canClaimLead(role, body.previous_agent_id));
    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await dispatchConversationAssigned({
      accountId,
      contactId: (conv.contact_id as string | null) ?? null,
      conversationId: conv.id as string,
      previousAgentId: body.previous_agent_id ?? null,
      nextAgentId,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
