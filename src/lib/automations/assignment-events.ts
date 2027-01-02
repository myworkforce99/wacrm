import { runAutomationsForTrigger } from './engine';

const MAX_ASSIGN_CHAIN_DEPTH = 2;

export interface DispatchAssignmentArgs {
  accountId: string;
  contactId?: string | null;
  conversationId?: string | null;
  previousAgentId?: string | null;
  nextAgentId?: string | null;
  vars?: Record<string, unknown>;
}

/**
 * Dispatch `conversation_assigned` automations whenever a conversation's
 * assignee changes to a concrete agent. Guards against no-op updates and
 * recursive assignment-automation chains.
 */
export async function dispatchConversationAssigned(
  args: DispatchAssignmentArgs
): Promise<void> {
  if (!args.accountId || !args.contactId || !args.nextAgentId) return;
  if (args.previousAgentId === args.nextAgentId) return;

  const rawDepth = Number(args.vars?._assign_chain_depth ?? 0);
  const depth = Number.isFinite(rawDepth) ? rawDepth : 0;
  if (depth >= MAX_ASSIGN_CHAIN_DEPTH) return;

  await runAutomationsForTrigger({
    accountId: args.accountId,
    triggerType: 'conversation_assigned',
    contactId: args.contactId,
    context: {
      conversation_id: args.conversationId ?? undefined,
      agent_id: args.nextAgentId,
      vars: {
        ...(args.vars ?? {}),
        assigned_agent_id: args.nextAgentId,
        _assign_chain_depth: depth + 1,
      },
    },
  }).catch((err) => {
    console.warn('[automations] conversation_assigned dispatch warning:', err);
  });
}
