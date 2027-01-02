import type {
  Automation,
  AutomationLogStepResult,
  AutomationStep,
  AutomationTriggerType,
  ConditionStepConfig,
  KeywordMatchTriggerConfig,
  InteractiveReplyTriggerConfig,
  TagTriggerConfig,
  SendMessageStepConfig,
  SendButtonsStepConfig,
  SendListStepConfig,
  SendTemplateStepConfig,
  SendWebhookStepConfig,
  TagStepConfig,
  UpdateContactFieldStepConfig,
  WaitStepConfig,
  CreateDealStepConfig,
  AssignConversationStepConfig,
  NotifyTeamStepConfig,
} from '@/types';
import { supabaseAdmin } from './admin-client';
import { sendPushToUser } from '@/lib/push';
import { addContactTagIfAbsent } from '@/lib/contacts/tag-write';
import {
  MAX_TAG_CHAIN_DEPTH,
  getTagChainDepth,
} from '@/lib/contacts/tag-chain';
import {
  engineSendText,
  engineSendTemplate,
  engineSendInteractive,
} from './meta-send';
import { validateInteractivePayload } from '@/lib/whatsapp/interactive';
import { isDeliverableUrl } from '@/lib/webhooks/ssrf';
import { parseBudget } from '@/lib/contacts/parse-budget';
import { resolveRoundRobinAgent } from '@/lib/routing/round-robin';
import { checkAccountSubscriptionBlocked } from '@/lib/billing/entitlements';

// ------------------------------------------------------------
// Public API
// ------------------------------------------------------------

export interface AutomationContext {
  /** Raw message text, for keyword_match + message_content conditions. */
  message_text?: string;
  /** Conversation the event belongs to, if any. */
  conversation_id?: string;
  /** Arbitrary variables accumulated during execution. */
  vars?: Record<string, unknown>;
  /** The tag id that was added, for tag_added trigger. */
  tag_id?: string;
  /** Agent the conversation was assigned to, for conversation_assigned. */
  agent_id?: string;
  /** Button / list-row id the customer tapped, for interactive_reply. */
  interactive_reply_id?: string;
}

export interface DispatchInput {
  /** Account-level tenancy key. Drives the lookup of which active
   *  automations to fire — `automations.account_id` is the tenant
   *  isolation after migration 017. Replaces the previous `userId`
   *  field; the per-automation user_id is read off each row when
   *  needed (sender identity for outbound messages, log audit). */
  accountId: string;
  triggerType: AutomationTriggerType;
  contactId?: string | null;
  context?: AutomationContext;
  /** Optional single-automation scope (e.g. per-rule SLA threshold sweeps). */
  onlyAutomationId?: string;
}

/**
 * Fire all active automations matching the given trigger for an
 * account.
 *
 * Must never throw — callers use fire-and-forget from the webhook.
 * All errors are caught and logged; per-automation failures are
 * recorded into automation_logs with status='failed'.
 */
export async function runAutomationsForTrigger(
  input: DispatchInput
): Promise<void> {
  try {
    const db = supabaseAdmin();

    const subCheck = await checkAccountSubscriptionBlocked(db, input.accountId);
    if (subCheck?.blocked) {
      return;
    }

    // Tenant isolation. `contactId` can be caller-supplied (the manual
    // POST /api/automations/engine entrypoint reads it straight from the
    // request body), and every step below runs through the service-role
    // client, which bypasses RLS. So before any step can touch the
    // contact, verify it actually belongs to this account. A foreign or
    // forged id is refused silently — callers are fire-and-forget, and a
    // distinct error would leak whether a given contact UUID exists.
    let hydratedContactVars: Record<string, unknown> = {};
    if (input.contactId) {
      const { data: owned, error: ownErr } = await db
        .from('contacts')
        .select('id, name, phone, email, company')
        .eq('id', input.contactId)
        .eq('account_id', input.accountId)
        .maybeSingle();
      if (ownErr) {
        console.error('[automations] contact ownership check failed:', ownErr);
        return;
      }
      if (!owned) {
        console.warn(
          '[automations] contact not in account, refusing dispatch',
          input.contactId
        );
        return;
      }
      const c = owned as {
        name?: string | null;
        phone?: string | null;
        email?: string | null;
        company?: string | null;
      };
      hydratedContactVars = {
        ...(c.name ? { name: c.name } : {}),
        ...(c.phone ? { phone: c.phone } : {}),
        ...(c.email ? { email: c.email } : {}),
        ...(c.company ? { company: c.company } : {}),
      };
    }

    let query = db
      .from('automations')
      .select('*')
      .eq('account_id', input.accountId)
      .eq('trigger_type', input.triggerType)
      .eq('is_active', true);

    if (input.onlyAutomationId) {
      query = query.eq('id', input.onlyAutomationId);
    }

    const { data: automations, error } = await query;

    if (error) {
      console.error('[automations] fetch failed:', error);
      return;
    }
    if (!automations || automations.length === 0) return;

    const mergedContext: AutomationContext = {
      ...(input.context ?? {}),
      vars: {
        ...hydratedContactVars,
        ...(input.context?.vars ?? {}),
      },
    };
    const hydratedInput: DispatchInput = { ...input, context: mergedContext };

    for (const automation of automations as Automation[]) {
      if (automation.trigger_type !== hydratedInput.triggerType) continue;
      if (
        hydratedInput.onlyAutomationId &&
        automation.id !== hydratedInput.onlyAutomationId
      ) {
        continue;
      }
      if (!triggerMatches(automation, hydratedInput.context)) continue;
      try {
        await executeAutomation(automation, hydratedInput);
      } catch (err) {
        console.error('[automations] execute failed:', automation.id, err);
      }
    }
  } catch (err) {
    console.error('[automations] dispatch failed:', err);
  }
}

/**
 * Resume a run that was parked at a wait step. Called from the cron
 * endpoint after it grabs a due `automation_pending_executions` row.
 */
export async function resumePendingExecution(pending: {
  id: string;
  automation_id: string;
  /** Audit-only; the automation row carries account_id for tenancy. */
  user_id: string;
  /** Account-scoped lookups read from the automation row, so this
   *  field is just here to mirror the row shape and keep the cron's
   *  pass-through self-documenting. */
  account_id: string;
  contact_id: string | null;
  log_id: string | null;
  parent_step_id: string | null;
  branch: 'yes' | 'no' | null;
  next_step_position: number;
  context: AutomationContext;
}): Promise<void> {
  const db = supabaseAdmin();
  const subCheck = await checkAccountSubscriptionBlocked(
    db,
    pending.account_id
  );
  if (subCheck?.blocked) {
    return;
  }

  const { data: automation, error } = await db
    .from('automations')
    .select('*')
    .eq('id', pending.automation_id)
    .single();

  if (error || !automation) {
    console.error(
      '[automations] resume: missing automation',
      pending.automation_id,
      error
    );
    await markPending(pending.id, 'failed');
    return;
  }

  try {
    await executeStepsFrom({
      automation: automation as Automation,
      contactId: pending.contact_id,
      context: pending.context ?? {},
      parentStepId: pending.parent_step_id,
      branch: pending.branch,
      startPosition: pending.next_step_position,
      logId: pending.log_id,
      triggerEvent: 'resumed_wait',
    });
    await markPending(pending.id, 'done');
  } catch (err) {
    console.error('[automations] resume failed:', err);
    await markPending(pending.id, 'failed');
  }
}

// ------------------------------------------------------------
// Internal execution
// ------------------------------------------------------------

async function executeAutomation(automation: Automation, input: DispatchInput) {
  const db = supabaseAdmin();

  const { data: log, error: logErr } = await db
    .from('automation_logs')
    .insert({
      automation_id: automation.id,
      // Tenancy: matches automation.account_id (NOT NULL post-017).
      account_id: automation.account_id,
      // Audit: keeps the historical "author of this automation"
      // pointer so logs still attribute to the right user even
      // after teammates join the account.
      user_id: automation.user_id,
      contact_id: input.contactId ?? null,
      trigger_event: input.triggerType,
      steps_executed: [],
      // Seeded pessimistically. The row is written BEFORE any step runs,
      // and every terminal path below overwrites it (`appendResults` at
      // the outermost scope, or `finalizeLog`). Seeding 'success' meant a
      // run that died mid-flight — the process frozen, the pod recycled —
      // left a permanent `status: 'success'` with `steps_executed: []`,
      // indistinguishable from an automation that genuinely had nothing
      // to do. 'failed' inverts that: the status only becomes success if
      // execution actually reached the end. See issue #409.
      status: 'failed',
    })
    .select()
    .single();

  if (logErr || !log) {
    console.error('[automations] cannot create log:', logErr);
    return;
  }

  await executeStepsFrom({
    automation,
    contactId: input.contactId ?? null,
    context: input.context ?? {},
    parentStepId: null,
    branch: null,
    startPosition: 0,
    logId: log.id,
    triggerEvent: input.triggerType,
  });

  // Atomic counter update via the SQL function from migration 007.
  // Doing this with a client-side read-modify-write raced when the
  // same automation fired for two contacts simultaneously — both
  // would read N and both write N+1, losing one count permanently.
  const { error: rpcErr } = await db.rpc(
    'increment_automation_execution_count',
    {
      p_automation_id: automation.id,
    }
  );
  if (rpcErr) {
    console.error('[automations] increment counter failed:', rpcErr);
  }
}

interface ExecuteArgs {
  automation: Automation;
  contactId: string | null;
  context: AutomationContext;
  parentStepId: string | null;
  branch: 'yes' | 'no' | null;
  startPosition: number;
  logId: string | null;
  triggerEvent: string;
}

async function executeStepsFrom(args: ExecuteArgs): Promise<void> {
  const db = supabaseAdmin();

  const baseQuery = db
    .from('automation_steps')
    .select('*')
    .eq('automation_id', args.automation.id)
    .gte('position', args.startPosition)
    .order('position', { ascending: true });

  const scoped =
    args.parentStepId === null
      ? baseQuery.is('parent_step_id', null)
      : baseQuery
          .eq('parent_step_id', args.parentStepId)
          .eq('branch', args.branch ?? 'yes');

  const { data: rawSteps, error: stepsErr } = await scoped;

  if (stepsErr) {
    await finalizeLog(args.logId, 'failed', stepsErr.message);
    return;
  }

  const steps = ((rawSteps ?? []) as AutomationStep[]).filter((s) => {
    if (args.parentStepId === null) return s.parent_step_id == null;
    return (
      s.parent_step_id === args.parentStepId &&
      (s.branch ?? 'yes') === (args.branch ?? 'yes')
    );
  });

  if (steps.length === 0) {
    if (args.parentStepId === null && args.logId) {
      await finalizeLog(args.logId, 'success', null);
    }
    return;
  }

  const results: AutomationLogStepResult[] = [];
  let status: 'success' | 'partial' | 'failed' = 'success';
  let errorMessage: string | null = null;

  for (const step of steps as AutomationStep[]) {
    // `wait` is the suspension point: enqueue and stop processing this
    // scope. The cron endpoint will pick it up later.
    if (step.step_type === 'wait') {
      const cfg = step.step_config as WaitStepConfig;
      const ms = waitMs(cfg);
      await db.from('automation_pending_executions').insert({
        automation_id: args.automation.id,
        // Tenancy: account_id required NOT NULL post-017.
        account_id: args.automation.account_id,
        user_id: args.automation.user_id,
        contact_id: args.contactId,
        log_id: args.logId,
        parent_step_id: args.parentStepId,
        branch: args.branch,
        next_step_position: step.position + 1,
        context: args.context,
        run_at: new Date(Date.now() + ms).toISOString(),
        status: 'pending',
      });
      results.push({
        step_id: step.id,
        step_type: step.step_type,
        status: 'success',
        detail: `waiting ${cfg.amount} ${cfg.unit}`,
      });
      status = 'partial';
      await appendResults(args.logId, results, status, errorMessage);
      return;
    }

    try {
      if (step.step_type === 'condition') {
        const cfg = step.step_config as ConditionStepConfig;
        const taken = await evaluateCondition(cfg, args);
        results.push({
          step_id: step.id,
          step_type: 'condition',
          status: 'success',
          detail: `branch=${taken ? 'yes' : 'no'}`,
        });
        // Recurse into the chosen branch at position 0 (children use their
        // own ordering within the branch scope).
        await executeStepsFrom({
          ...args,
          parentStepId: step.id,
          branch: taken ? 'yes' : 'no',
          startPosition: 0,
          logId: args.logId,
        });
        continue;
      }

      const detail = await runStep(step, args);
      results.push({
        step_id: step.id,
        step_type: step.step_type,
        status: 'success',
        detail,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      results.push({
        step_id: step.id,
        step_type: step.step_type,
        status: 'failed',
        detail: msg,
      });
      status = 'failed';
      errorMessage = msg;
      break;
    }
  }

  if (args.parentStepId === null) {
    await appendResults(args.logId, results, status, errorMessage);
  } else {
    // Nested branch — just append results; parent scope decides final status.
    await appendResults(args.logId, results, null, errorMessage);
  }
}

async function runStep(
  step: AutomationStep,
  args: ExecuteArgs
): Promise<string> {
  const db = supabaseAdmin();

  switch (step.step_type) {
    case 'send_message': {
      const cfg = step.step_config as SendMessageStepConfig & {
        body?: string;
      };
      if (!args.contactId) throw new Error('send_message needs a contact');
      const text = interpolate(cfg.text ?? cfg.body, args);
      if (!text.trim()) throw new Error('send_message has empty text');
      const conversationId = await resolveConversationId(args);

      // Optional 24h-window fallback: if outside Meta's customer-service
      // window and a fallback template is configured, send via template.
      if (cfg.fallback_template_name) {
        const { data: conv } = await db
          .from('conversations')
          .select('last_customer_message_at')
          .eq('id', conversationId)
          .maybeSingle();
        const lastInboundMs = conv?.last_customer_message_at
          ? Date.parse(String(conv.last_customer_message_at))
          : NaN;
        const outsideWindow =
          !Number.isFinite(lastInboundMs) ||
          Date.now() - lastInboundMs > 24 * 60 * 60 * 1000;

        if (outsideWindow) {
          const resolved = await resolveLocalizedTemplate(
            db,
            args.automation.account_id,
            cfg.fallback_template_name,
            cfg.fallback_template_language
          );
          const { data: approvedTpl } = await db
            .from('message_templates')
            .select('name, language, status')
            .eq('account_id', args.automation.account_id)
            .eq('name', resolved.templateName)
            .eq('status', 'APPROVED')
            .maybeSingle();
          if (!approvedTpl) {
            return `skipped: outside 24h window and fallback template "${resolved.templateName}" is not approved`;
          }
          const params = (cfg.fallback_template_params ?? []).map((p) =>
            interpolate(String(p ?? ''), args)
          );
          const { whatsapp_message_id } = await engineSendTemplate({
            accountId: args.automation.account_id,
            userId: args.automation.user_id,
            conversationId,
            contactId: args.contactId,
            templateName: approvedTpl.name as string,
            language: (approvedTpl.language as string) || resolved.language,
            params,
          });
          return `fallback template sent via Meta (${whatsapp_message_id})`;
        }
      }

      const { whatsapp_message_id } = await engineSendText({
        accountId: args.automation.account_id,
        userId: args.automation.user_id,
        conversationId,
        contactId: args.contactId,
        text,
      });
      return `sent via Meta (${whatsapp_message_id})`;
    }

    case 'send_buttons':
    case 'send_list': {
      const rawPayload = step.step_config as
        SendButtonsStepConfig | SendListStepConfig;
      if (!args.contactId) throw new Error(`${step.step_type} needs a contact`);
      const payload = interpolateInteractivePayload(rawPayload, args);
      // Validate against Meta's limits before the network call so a bad
      // payload surfaces as a clear failed-step detail rather than a raw
      // Meta 400 mid-conversation.
      const check = validateInteractivePayload(payload);
      if (!check.ok) throw new Error(check.error);
      const conversationId = await resolveConversationId(args);
      const { whatsapp_message_id } = await engineSendInteractive({
        accountId: args.automation.account_id,
        userId: args.automation.user_id,
        conversationId,
        contactId: args.contactId,
        payload,
      });
      return `interactive sent via Meta (${whatsapp_message_id})`;
    }

    case 'send_template': {
      const cfg = step.step_config as SendTemplateStepConfig;
      if (!args.contactId) throw new Error('send_template needs a contact');
      if (!cfg.template_name)
        throw new Error('send_template needs template_name');
      // Section R6: swap to approved Hindi sibling if account prefers hi/hi-en.
      const resolved = await resolveLocalizedTemplate(
        db,
        args.automation.account_id,
        cfg.template_name,
        cfg.language
      );
      const conversationId = await resolveConversationId(args, {
        allowCreate: args.triggerEvent === 'new_contact_created',
      });
      // Meta templates use positional {{1}}, {{2}}, … placeholders, so
      // we MUST emit params in strict numeric order. Lexicographic sort
      // of "1", "2", …, "10" yields "1", "10", "2", … which silently
      // scrambles every template with ≥10 variables.
      const params = cfg.variables
        ? Object.keys(cfg.variables)
            .sort((a, b) => {
              const na = Number(a);
              const nb = Number(b);
              const aNum = Number.isFinite(na);
              const bNum = Number.isFinite(nb);
              if (aNum && bNum) return na - nb;
              if (aNum) return -1;
              if (bNum) return 1;
              return a.localeCompare(b);
            })
            .map((k) => interpolate(String(cfg.variables![k] ?? ''), args))
        : [];
      const { whatsapp_message_id } = await engineSendTemplate({
        accountId: args.automation.account_id,
        userId: args.automation.user_id,
        conversationId,
        contactId: args.contactId,
        templateName: resolved.templateName,
        language: resolved.language,
        params,
      });
      return `template sent via Meta (${whatsapp_message_id})`;
    }

    case 'notify_team': {
      const cfg = step.step_config as NotifyTeamStepConfig;
      if (!cfg.title?.trim()) throw new Error('notify_team needs a title');

      const recipientIds = new Set<string>();
      let assignedAgentId = args.context.agent_id ?? null;

      if (!assignedAgentId && args.context.conversation_id) {
        const { data: conv } = await db
          .from('conversations')
          .select('assigned_agent_id')
          .eq('id', args.context.conversation_id)
          .maybeSingle();
        assignedAgentId =
          (conv as { assigned_agent_id?: string | null } | null)
            ?.assigned_agent_id ?? null;
      }

      if (
        (cfg.target === 'assigned_agent' || cfg.target === 'both') &&
        assignedAgentId
      ) {
        recipientIds.add(assignedAgentId);
      }

      let agentName = 'Unassigned';
      if (assignedAgentId) {
        const { data: prof } = await db
          .from('profiles')
          .select('full_name, email')
          .eq('user_id', assignedAgentId)
          .maybeSingle();
        const p = prof as {
          full_name?: string | null;
          email?: string | null;
        } | null;
        if (p?.full_name || p?.email) {
          agentName = p.full_name || p.email || 'Unassigned';
        }
      }

      if (cfg.target === 'admins' || cfg.target === 'both') {
        const { data: admins } = await db
          .from('profiles')
          .select('user_id')
          .eq('account_id', args.automation.account_id)
          .in('account_role', ['owner', 'admin']);
        for (const a of admins ?? []) {
          if (a.user_id) recipientIds.add(String(a.user_id));
        }
      }

      const enrichedArgs: ExecuteArgs = {
        ...args,
        context: {
          ...args.context,
          vars: {
            ...(args.context.vars ?? {}),
            contact_name:
              (args.context.vars?.contact_name as string | undefined) ??
              (args.context.vars?.name as string | undefined) ??
              'Lead',
            agent_name:
              (args.context.vars?.agent_name as string | undefined) ??
              agentName,
          },
        },
      };

      const title = interpolate(cfg.title, enrichedArgs).trim();
      const body = cfg.body ? interpolate(cfg.body, enrichedArgs).trim() : null;
      const notifType =
        args.triggerEvent === 'sla_breach'
          ? 'sla_breach'
          : args.triggerEvent === 'stale_lead'
            ? 'stale_lead'
            : 'conversation_assigned';

      if (recipientIds.size === 0) {
        return 'skipped: no team recipients resolved';
      }

      const rows = Array.from(recipientIds).map((uid) => ({
        account_id: args.automation.account_id,
        user_id: uid,
        type: notifType,
        contact_id: args.contactId ?? null,
        title,
        body,
        action_url: args.context.conversation_id
          ? `/inbox?c=${args.context.conversation_id}`
          : args.contactId
            ? `/contacts?id=${args.contactId}`
            : null,
      }));
      const { error: notifErr } = await db.from('notifications').insert(rows);
      if (notifErr)
        throw new Error(`notify_team insert failed: ${notifErr.message}`);

      if (cfg.create_task && args.contactId) {
        const taskOwner =
          assignedAgentId ??
          Array.from(recipientIds)[0] ??
          args.automation.user_id;
        await db.from('tasks').insert({
          account_id: args.automation.account_id,
          contact_id: args.contactId,
          title,
          due_at: new Date().toISOString(),
          assigned_to: taskOwner,
          created_by: args.automation.user_id,
        });
      }

      for (const uid of recipientIds) {
        void sendPushToUser(uid, {
          title,
          body: body ?? '',
          url: args.context.conversation_id
            ? `/inbox?c=${args.context.conversation_id}`
            : '/notifications',
        }).catch(() => {});
      }

      return `notified ${recipientIds.size} team member(s)`;
    }

    case 'add_tag': {
      const cfg = step.step_config as TagStepConfig;
      if (!args.contactId || !cfg.tag_id)
        throw new Error('add_tag needs contact + tag_id');
      const added = await addContactTagIfAbsent(db, {
        accountId: args.automation.account_id,
        contactId: args.contactId,
        tagId: cfg.tag_id,
      });
      if (!added) return `tag ${cfg.tag_id} already present`;

      const depth = getTagChainDepth(args.context);
      if (depth >= MAX_TAG_CHAIN_DEPTH) {
        console.warn('[automations] tag_added chain depth limit reached', {
          automationId: args.automation.id,
          contactId: args.contactId,
          tagId: cfg.tag_id,
          depth,
        });
        return `tag ${cfg.tag_id} added; tag_added dispatch skipped at depth ${depth}`;
      }

      await runAutomationsForTrigger({
        accountId: args.automation.account_id,
        triggerType: 'tag_added',
        contactId: args.contactId,
        context: {
          ...args.context,
          tag_id: cfg.tag_id,
          vars: {
            ...(args.context.vars ?? {}),
            _tag_chain_depth: depth + 1,
          },
        },
      });
      return `tag ${cfg.tag_id} added and tag_added dispatched`;
    }

    case 'remove_tag': {
      // See add_tag: tenant scoping relies on the runAutomationsForTrigger
      // ownership guard, since contact_tags carries no account_id.
      const cfg = step.step_config as TagStepConfig;
      if (!args.contactId || !cfg.tag_id)
        throw new Error('remove_tag needs contact + tag_id');
      await db
        .from('contact_tags')
        .delete()
        .eq('contact_id', args.contactId)
        .eq('tag_id', cfg.tag_id);
      return `tag ${cfg.tag_id} removed`;
    }

    case 'assign_conversation': {
      const cfg = step.step_config as AssignConversationStepConfig;
      if (!args.contactId)
        throw new Error('assign_conversation needs a contact');
      let agentId = cfg.agent_id;
      if (cfg.mode === 'round_robin') {
        agentId = await resolveRoundRobinAgent(db, {
          accountId: args.automation.account_id,
          contactId: args.contactId,
        });
      }
      if (!agentId) {
        // Section S2: If ALL agents are unavailable, alert admin via push
        const { data: admins } = await db
          .from('profiles')
          .select('user_id')
          .eq('account_id', args.automation.account_id)
          .eq('account_role', 'admin');

        if (admins && admins.length > 0) {
          const notifications = admins.map((admin) => ({
            account_id: args.automation.account_id,
            user_id: admin.user_id,
            type: 'conversation_assigned',
            contact_id: args.contactId,
            title: 'Unassigned Lead Alert',
            body: 'All agents are unavailable. A new lead needs assignment.',
          }));
          await db.from('notifications').insert(notifications);
        }
        return 'no agent resolved, alerted admin';
      }
      const { data: existingConv } = await db
        .from('conversations')
        .select('id, assigned_agent_id')
        .eq('account_id', args.automation.account_id)
        .eq('contact_id', args.contactId)
        .maybeSingle();

      const prevAgentId =
        (existingConv as { assigned_agent_id?: string | null } | null)
          ?.assigned_agent_id ?? null;

      await db
        .from('conversations')
        .update({ assigned_agent_id: agentId })
        .eq('account_id', args.automation.account_id)
        .eq('contact_id', args.contactId);

      // Section S3: Auto-assignment audit enrichment per MULTI_AGENT_WORKFLOW_TESTING_PLAN.md
      const { data: recentHistory } = await db
        .from('assignment_history')
        .select('id')
        .eq('contact_id', args.contactId)
        .eq('to_agent_id', agentId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (recentHistory) {
        await db
          .from('assignment_history')
          .update({ reason: 'auto_round_robin' })
          .eq('id', recentHistory.id);
      }

      const rawDepth = Number(args.context.vars?._assign_chain_depth ?? 0);
      const nextDepth = (Number.isFinite(rawDepth) ? rawDepth : 0) + 1;
      if (
        prevAgentId !== agentId &&
        args.triggerEvent !== 'conversation_assigned' &&
        nextDepth < 2
      ) {
        await runAutomationsForTrigger({
          accountId: args.automation.account_id,
          triggerType: 'conversation_assigned',
          contactId: args.contactId,
          context: {
            ...args.context,
            conversation_id:
              (existingConv as { id?: string } | null)?.id ??
              args.context.conversation_id,
            agent_id: agentId,
            vars: {
              ...(args.context.vars ?? {}),
              assigned_agent_id: agentId,
              _assign_chain_depth: nextDepth,
            },
          },
        }).catch(() => {});
      }

      return `assigned to ${agentId}`;
    }

    case 'update_contact_field': {
      const cfg = step.step_config as UpdateContactFieldStepConfig;
      if (!args.contactId)
        throw new Error('update_contact_field needs a contact');
      // Resolve workflow variables ({{ vars.* }}, {{ message.text }}) so custom
      // values can be populated dynamically from the triggering context.
      const value = interpolate(cfg.value, args);

      // Custom fields are encoded as `custom:<custom_field_id>`; anything else
      // is a built-in contact column.
      if (cfg.field.startsWith('custom:')) {
        const customFieldId = cfg.field.slice('custom:'.length);
        if (customFieldId.startsWith('lead_details.')) {
          cfg.field = customFieldId;
        } else {
          if (!customFieldId) {
            return `field ${cfg.field} not writable from automations`;
          }
          // Defense in depth: the service-role client bypasses RLS, so confirm
          // the field definition belongs to this account before writing.
          const { data: field } = await db
            .from('custom_fields')
            .select('id')
            .eq('id', customFieldId)
            .eq('account_id', args.automation.account_id)
            .maybeSingle();
          if (!field) {
            return `field ${cfg.field} not writable from automations`;
          }
          // Upsert on the table's UNIQUE(contact_id, custom_field_id) so repeated
          // runs overwrite rather than duplicate. Tenancy is enforced above and,
          // for the contact side, by the entry-point ownership guard.
          await db.from('contact_custom_values').upsert(
            {
              contact_id: args.contactId,
              custom_field_id: customFieldId,
              value,
            },
            { onConflict: 'contact_id,custom_field_id' }
          );
          return `custom field updated`;
        }
      }

      if (cfg.field.startsWith('lead_details.')) {
        const leadField = cfg.field.slice('lead_details.'.length);
        const allowedLeadFields = new Set([
          'budget_min',
          'budget_max',
          'location_preference',
          'property_type',
          'intent',
          'source',
          'configuration_preference',
          'possession_preference',
        ]);
        if (!allowedLeadFields.has(leadField)) {
          return `field ${cfg.field} not writable from automations`;
        }

        let finalValue: unknown = value;
        if (leadField === 'budget_max' || leadField === 'budget_min') {
          finalValue = parseBudget(value);
          if (finalValue === null) {
            return `could not parse budget value ${value}`;
          }
        } else if (leadField === 'configuration_preference') {
          finalValue = [value];
        }

        await db.from('lead_details').upsert(
          {
            account_id: args.automation.account_id,
            contact_id: args.contactId,
            [leadField]: finalValue,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'contact_id' }
        );

        return `${cfg.field} updated`;
      }

      const allowed = new Set(['name', 'email', 'company']);
      if (!allowed.has(cfg.field)) {
        return `field ${cfg.field} not writable from automations`;
      }
      // Defense in depth: scope the service-role write to the account so
      // a future caller that skips the entry-point ownership guard still
      // cannot write across tenants.
      await db
        .from('contacts')
        .update({ [cfg.field]: value, updated_at: new Date().toISOString() })
        .eq('id', args.contactId)
        .eq('account_id', args.automation.account_id);
      return `${cfg.field} updated`;
    }

    case 'create_deal': {
      const cfg = step.step_config as CreateDealStepConfig;
      if (!cfg.pipeline_id || !cfg.stage_id)
        throw new Error('create_deal needs pipeline + stage');
      // Match the account's configured default currency rather than
      // the static `deals.currency` DB default — keeps automation-
      // created deals consistent with the one-currency-per-account
      // rule (issue #218). Fall back to INR if the row is somehow
      // missing the value (pre-021 forks).
      const { data: acct } = await db
        .from('accounts')
        .select('default_currency')
        .eq('id', args.automation.account_id)
        .maybeSingle();
      await db.from('deals').insert({
        // Tenancy + audit, same split as automation_logs above.
        account_id: args.automation.account_id,
        user_id: args.automation.user_id,
        pipeline_id: cfg.pipeline_id,
        stage_id: cfg.stage_id,
        contact_id: args.contactId,
        title: interpolate(cfg.title, args),
        value: cfg.value ?? 0,
        currency: acct?.default_currency ?? 'INR',
        status: 'open',
      });
      return 'deal created';
    }

    case 'send_webhook': {
      const cfg = step.step_config as SendWebhookStepConfig;
      if (!cfg.url) throw new Error('send_webhook needs url');
      // SSRF guard: the URL and headers are account-controlled and the
      // server makes the request, so refuse any destination that resolves
      // to a private / loopback / link-local / reserved address. Mirrors
      // the webhook_endpoints delivery path (see lib/webhooks/deliver.ts).
      if (!(await isDeliverableUrl(cfg.url))) {
        throw new Error('send_webhook: destination not allowed');
      }
      const body = cfg.body_template
        ? interpolate(cfg.body_template, args)
        : JSON.stringify(args.context);
      const res = await fetch(cfg.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(cfg.headers ?? {}) },
        body,
        // Do NOT follow redirects — a public URL could 3xx-bounce to an
        // internal address, defeating the guard above. Bound the request
        // so a hung/slow internal host can't tie up the runner.
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`webhook returned ${res.status}`);
      return `webhook ${res.status}`;
    }

    case 'close_conversation': {
      if (!args.contactId)
        throw new Error('close_conversation needs a contact');
      await db
        .from('conversations')
        .update({ status: 'closed', updated_at: new Date().toISOString() })
        .eq('account_id', args.automation.account_id)
        .eq('contact_id', args.contactId);
      return 'conversation closed';
    }

    default:
      return `unknown step: ${step.step_type}`;
  }
}

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------

/**
 * Pick the conversation a send-type step should use. Prefer the id the
 * webhook handed us (it's the one that just got the inbound message);
 * fall back to the contact's conversation for resumed/wait paths and
 * manual engine POSTs. Throws if none exists — send steps have
 * no meaningful target without a conversation.
 */
async function resolveConversationId(
  args: ExecuteArgs,
  opts?: { allowCreate?: boolean }
): Promise<string> {
  const fromCtx = args.context.conversation_id;
  if (fromCtx) return fromCtx;
  if (!args.contactId)
    throw new Error('cannot resolve conversation: no contact');
  const db = supabaseAdmin();
  const { data, error } = await db
    .from('conversations')
    .select('id')
    .eq('account_id', args.automation.account_id)
    .eq('contact_id', args.contactId)
    .maybeSingle();
  if (error) throw new Error(`conversation lookup failed: ${error.message}`);
  const foundId = (data as { id?: string } | null)?.id;
  if (foundId) return foundId;

  if (opts?.allowCreate) {
    const { data: created, error: insErr } = await db
      .from('conversations')
      .insert({
        account_id: args.automation.account_id,
        user_id: args.automation.user_id,
        contact_id: args.contactId,
        status: 'open',
      })
      .select('id')
      .single();
    if (!insErr && (created as { id?: string } | null)?.id) {
      return (created as { id: string }).id;
    }
    if (insErr && insErr.code === '23505') {
      const { data: raced } = await db
        .from('conversations')
        .select('id')
        .eq('account_id', args.automation.account_id)
        .eq('contact_id', args.contactId)
        .maybeSingle();
      if ((raced as { id?: string } | null)?.id) {
        return (raced as { id: string }).id;
      }
    }
  }

  const prefix =
    args.triggerEvent === 'tag_added'
      ? 'tag_added automation cannot send'
      : 'cannot send';
  throw new Error(`${prefix}: contact has no existing conversation`);
}

/** Letter, digit or underscore in any script — the "inside a word" test. */
const WORD_CHAR = '[\\p{L}\\p{N}_]';

/**
 * Whole-word keyword test, behind `match_type: 'word'` (issue #409 — a
 * one-letter keyword under `contains` fires on every message containing
 * that letter, e.g. "k" on "thanks").
 *
 * Deliberately NOT `\b`, which is defined against `[A-Za-z0-9_]` and so
 * breaks two cases that matter for WhatsApp traffic:
 *
 *   - A keyword carrying punctuation: `/\bhi!\b/` demands a word character
 *     after the "!", so it never matches "say hi!".
 *   - Any non-Latin script: every character of "안녕" is a non-word
 *     character to `\b`, so `/\b안녕\b/` matches nothing at all.
 *
 * Unicode-aware lookarounds handle both. Note this really is word-based:
 * it won't find "안녕" inside "안녕하세요", because a language that doesn't
 * delimit words with spaces has no word edge there. That's what `contains`
 * is for, and it stays the default.
 *
 * Exported for direct unit testing of the escaping / boundary edges.
 */
export function matchesWholeWord(
  text: string,
  keyword: string,
  caseSensitive = false
): boolean {
  if (!keyword) return false;
  // The keyword is account-supplied free text, so metacharacters have to
  // be literal — otherwise "(" is an unterminated group and RegExp throws.
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `(?<!${WORD_CHAR})${escaped}(?!${WORD_CHAR})`,
    caseSensitive ? 'u' : 'iu'
  );
  return pattern.test(text);
}

export function triggerMatches(
  automation: Automation,
  ctx: AutomationContext | undefined
): boolean {
  if (automation.trigger_type === 'keyword_match') {
    const cfg = automation.trigger_config as KeywordMatchTriggerConfig;
    if (!cfg?.keywords || cfg.keywords.length === 0) return false;
    const text = (ctx?.message_text ?? '').toString();
    if (!text) return false;
    if (cfg.match_type === 'word') {
      return cfg.keywords.some((raw) =>
        matchesWholeWord(text, raw, cfg.case_sensitive)
      );
    }
    const haystack = cfg.case_sensitive ? text : text.toLowerCase();
    return cfg.keywords.some((raw) => {
      const k = cfg.case_sensitive ? raw : raw.toLowerCase();
      return cfg.match_type === 'exact' ? haystack === k : haystack.includes(k);
    });
  }

  // Match on the tapped button / list-row id (exact). Lets multi-step
  // menus be chained: automation A sends buttons, automation B fires on
  // the reply id and sends the next step.
  if (automation.trigger_type === 'interactive_reply') {
    const cfg = automation.trigger_config as InteractiveReplyTriggerConfig;
    const replyId = ctx?.interactive_reply_id;
    if (
      !replyId ||
      !Array.isArray(cfg?.reply_ids) ||
      cfg.reply_ids.length === 0
    ) {
      return false;
    }
    return cfg.reply_ids.includes(replyId);
  }

  if (automation.trigger_type === 'tag_added') {
    const cfg = automation.trigger_config as TagTriggerConfig;
    const tagId = ctx?.tag_id;
    return Boolean(tagId && cfg?.tag_id && cfg.tag_id === tagId);
  }

  return true;
}

async function evaluateCondition(
  cfg: ConditionStepConfig,
  args: ExecuteArgs
): Promise<boolean> {
  const db = supabaseAdmin();
  switch (cfg.subject) {
    case 'tag_presence': {
      if (!args.contactId || !cfg.operand) return false;
      // contact_tags has no account_id column (its RLS keys off the parent
      // contact), so tenant scoping here relies on the contact-ownership
      // guard in runAutomationsForTrigger.
      const { count } = await db
        .from('contact_tags')
        .select('id', { count: 'exact', head: true })
        .eq('contact_id', args.contactId)
        .eq('tag_id', cfg.operand);
      return (count ?? 0) > 0;
    }
    case 'contact_field': {
      if (!args.contactId || !cfg.operand) return false;
      const expected = String(cfg.value ?? '').trim();

      if (cfg.operand.startsWith('lead_details.')) {
        const leadField = cfg.operand.slice('lead_details.'.length);
        const allowedLeadFields = new Set([
          'budget_min',
          'budget_max',
          'location_preference',
          'property_type',
          'intent',
          'source',
          'configuration_preference',
          'possession_preference',
        ]);
        if (!allowedLeadFields.has(leadField)) return false;
        const { data } = await db
          .from('lead_details')
          .select(leadField)
          .eq('contact_id', args.contactId)
          .eq('account_id', args.automation.account_id)
          .maybeSingle();
        const v = (data as Record<string, unknown> | null)?.[leadField];
        if (v == null) return false;
        if (Array.isArray(v)) {
          return v.some(
            (item) =>
              String(item).trim().toLowerCase() === expected.toLowerCase()
          );
        }
        if (leadField === 'budget_min' || leadField === 'budget_max') {
          const parsed = parseBudget(expected);
          if (parsed !== null && Number.isFinite(Number(v))) {
            return Number(v) === parsed;
          }
        }
        return String(v).trim().toLowerCase() === expected.toLowerCase();
      }

      if (cfg.operand.startsWith('custom:')) {
        const customFieldId = cfg.operand.slice('custom:'.length);
        if (!customFieldId) return false;
        const { data: field } = await db
          .from('custom_fields')
          .select('id')
          .eq('id', customFieldId)
          .eq('account_id', args.automation.account_id)
          .maybeSingle();
        if (!field) return false;
        const { data } = await db
          .from('contact_custom_values')
          .select('value')
          .eq('contact_id', args.contactId)
          .eq('custom_field_id', customFieldId)
          .maybeSingle();
        const v = (data as { value?: unknown } | null)?.value;
        return (
          v != null && String(v).trim().toLowerCase() === expected.toLowerCase()
        );
      }

      // Scope to the account so the condition can't be turned into a
      // cross-tenant read oracle via the service-role client.
      const { data } = await db
        .from('contacts')
        .select(cfg.operand)
        .eq('id', args.contactId)
        .eq('account_id', args.automation.account_id)
        .maybeSingle();
      const v = (data as Record<string, unknown> | null)?.[cfg.operand];
      return v != null && String(v) === String(cfg.value ?? '');
    }
    case 'message_content': {
      const text = (args.context.message_text ?? '').toString();
      return text.toLowerCase().includes((cfg.value ?? '').toLowerCase());
    }
    case 'time_of_day': {
      // operand form "HH:mm-HH:mm" — evaluated in account timezone
      // (defaults to Asia/Kolkata), supporting over-midnight ranges like "18:00-09:00".
      const [from, to] = (cfg.operand ?? '').split('-');
      if (!from || !to) return false;
      const { data: acc } = await db
        .from('accounts')
        .select('settings')
        .eq('id', args.automation.account_id)
        .maybeSingle();
      const rawTz = (acc?.settings as Record<string, unknown> | null)?.timezone;
      const tz =
        typeof rawTz === 'string' && rawTz.trim()
          ? rawTz.trim()
          : 'Asia/Kolkata';
      let mins: number;
      try {
        const parts = new Intl.DateTimeFormat('en-GB', {
          timeZone: tz,
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).formatToParts(new Date());
        const h =
          Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
        const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
        mins = h * 60 + m;
      } catch {
        const now = new Date();
        mins = now.getUTCHours() * 60 + now.getUTCMinutes();
      }
      const parse = (s: string) => {
        const [h, m] = s.split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
      };
      const f = parse(from);
      const t = parse(to);
      return f <= t ? mins >= f && mins < t : mins >= f || mins < t;
    }
    default:
      return false;
  }
}

function waitMs(cfg: WaitStepConfig): number {
  const unitMs =
    cfg.unit === 'days'
      ? 86_400_000
      : cfg.unit === 'hours'
        ? 3_600_000
        : 60_000;
  return Math.max(1_000, cfg.amount * unitMs);
}

function resolveInterpolationKey(key: string, args: ExecuteArgs): string {
  const trimmed = key.trim();
  if (trimmed === 'message.text') {
    return String(args.context.message_text ?? '');
  }
  if (trimmed.startsWith('vars.')) {
    const prop = trimmed.slice('vars.'.length);
    return String(args.context.vars?.[prop] ?? '');
  }
  if (trimmed.startsWith('contact.')) {
    const prop = trimmed.slice('contact.'.length);
    return String(args.context.vars?.[prop] ?? '');
  }
  if (!trimmed.includes('.')) {
    const v = args.context.vars?.[trimmed];
    if (v !== undefined && v !== null) return String(v);
    if (trimmed === 'message_text') {
      return String(args.context.message_text ?? '');
    }
  }
  return '';
}

export function interpolate(s: string, args: ExecuteArgs): string {
  if (!s) return '';
  let out = s;
  for (let i = 0; i < 4; i++) {
    const next = out.replace(
      /\{\{#if\s+([\w.]+)\s*\}\}([\s\S]*?)\{\{\/if\}\}/g,
      (_, key: string, body: string) => {
        const val = resolveInterpolationKey(key, args).trim().toLowerCase();
        const isTruthy =
          val.length > 0 &&
          val !== 'false' &&
          val !== '0' &&
          val !== 'no' &&
          val !== 'off';
        const [whenTrue, whenFalse = ''] = body.split(/\{\{(?:#?else)\}\}/);
        return isTruthy ? whenTrue : whenFalse;
      }
    );
    if (next === out) break;
    out = next;
  }
  return out.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key: string) =>
    resolveInterpolationKey(key, args)
  );
}

function interpolateInteractivePayload<
  T extends SendButtonsStepConfig | SendListStepConfig,
>(payload: T, args: ExecuteArgs): T {
  const header = payload.header
    ? interpolate(payload.header, args)
    : payload.header;
  const footer = payload.footer
    ? interpolate(payload.footer, args)
    : payload.footer;
  const body = interpolate(payload.body, args);
  if (payload.kind === 'buttons') {
    return {
      ...payload,
      header,
      footer,
      body,
      buttons: (payload.buttons ?? []).map((b) => ({
        ...b,
        title: interpolate(b.title, args),
      })),
    };
  }
  return {
    ...payload,
    header,
    footer,
    body,
    button_label: interpolate(payload.button_label, args),
    sections: (payload.sections ?? []).map((sec) => ({
      ...sec,
      title: sec.title ? interpolate(sec.title, args) : sec.title,
      rows: (sec.rows ?? []).map((r) => ({
        ...r,
        title: interpolate(r.title, args),
        description: r.description
          ? interpolate(r.description, args)
          : r.description,
      })),
    })),
  };
}

async function appendResults(
  logId: string | null,
  newItems: AutomationLogStepResult[],
  status: 'success' | 'partial' | 'failed' | null,
  errorMessage: string | null
) {
  if (!logId) return;
  const db = supabaseAdmin();
  const { data: existing } = await db
    .from('automation_logs')
    .select('steps_executed, status')
    .eq('id', logId)
    .single();
  const merged = [
    ...((existing?.steps_executed as AutomationLogStepResult[] | undefined) ??
      []),
    ...newItems,
  ];
  const update: Record<string, unknown> = { steps_executed: merged };
  // Only overwrite status on the outermost scope — nested branches pass null.
  if (status !== null) {
    update.status = status;
  }
  if (errorMessage) update.error_message = errorMessage;
  await db.from('automation_logs').update(update).eq('id', logId);
}

async function finalizeLog(
  logId: string | null,
  status: 'success' | 'partial' | 'failed',
  errorMessage: string | null
) {
  if (!logId) return;
  await supabaseAdmin()
    .from('automation_logs')
    .update({ status, error_message: errorMessage })
    .eq('id', logId);
}

async function markPending(id: string, status: 'done' | 'failed') {
  await supabaseAdmin()
    .from('automation_pending_executions')
    .update({ status })
    .eq('id', id);
}

// ---------------------------------------------------------------
// Section R6: Language selection helper (Meta-compliant)
//
// When account.preferred_language is 'hi' or 'hi-en', look up an
// APPROVED sibling in `message_templates` sharing the same valid
// snake_case `name` with `language = 'hi'` (Meta keys templates by
// `(name, language)`). Falls back to a `<name>_hi` snake_case
// sibling if one exists, otherwise returns the original name/lang.
// ---------------------------------------------------------------
export async function resolveLocalizedTemplate(
  db: ReturnType<typeof supabaseAdmin>,
  accountId: string,
  templateName: string,
  language?: string
): Promise<{ templateName: string; language?: string }> {
  if (language === 'hi' || templateName.endsWith('_hi')) {
    return { templateName, language };
  }

  const { data: acc } = await db
    .from('accounts')
    .select('preferred_language')
    .eq('id', accountId)
    .maybeSingle();

  const lang =
    (acc as { preferred_language?: string | null } | null)
      ?.preferred_language ?? 'en';
  if (lang === 'en') return { templateName, language };

  // Preferred Meta pattern: same snake_case name, language='hi'.
  const { data: hiLangRow } = await db
    .from('message_templates')
    .select('name, language')
    .eq('account_id', accountId)
    .eq('name', templateName)
    .eq('language', 'hi')
    .eq('status', 'APPROVED')
    .maybeSingle();

  if (hiLangRow) {
    return { templateName, language: 'hi' };
  }

  // Legacy valid snake_case fallback: `<name>_hi`.
  const hiName = `${templateName}_hi`;
  const { data: hiSibling } = await db
    .from('message_templates')
    .select('name, language')
    .eq('account_id', accountId)
    .eq('name', hiName)
    .eq('status', 'APPROVED')
    .maybeSingle();

  if (hiSibling) {
    return {
      templateName: hiName,
      language: (hiSibling as { language?: string | null }).language ?? 'hi',
    };
  }

  return { templateName, language };
}
