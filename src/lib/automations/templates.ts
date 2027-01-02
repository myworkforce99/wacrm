import type {
  AutomationStepConfig,
  AutomationStepType,
  AutomationTriggerConfig,
  AutomationTriggerType,
} from '@/types';

export type TemplateSlug =
  | 'welcome_message'
  | 'out_of_office'
  | 'lead_qualifier'
  | 'follow_up_reminder'
  | 'sla_breach_notify'
  | 'stale_lead_notify';

export interface TemplateStepSeed {
  step_type: AutomationStepType;
  step_config: AutomationStepConfig;
  branch?: 'yes' | 'no' | null;
  /** Index (within this seed list) of the Condition parent, if nested. */
  parent_index?: number | null;
}

export interface AutomationTemplateDefinition {
  slug: TemplateSlug;
  name: string;
  description: string;
  trigger_type: AutomationTriggerType;
  trigger_config: AutomationTriggerConfig;
  steps: TemplateStepSeed[];
}

export const AUTOMATION_TEMPLATES: Record<
  TemplateSlug,
  AutomationTemplateDefinition
> = {
  welcome_message: {
    slug: 'welcome_message',
    name: 'Welcome Message',
    description: 'Auto-reply to first-time contacts with a greeting.',
    // first_inbound_message (added in PR #33) catches both brand-new
    // contacts AND manually-added/imported contacts on their first-ever
    // reply, which is what a user setting up a "welcome" automation
    // almost always wants. new_contact_created would miss the
    // manually-imported case.
    trigger_type: 'first_inbound_message',
    trigger_config: {},
    steps: [
      {
        step_type: 'send_message',
        step_config: {
          text: "Hi! 👋 Thanks for reaching out. We'll get back to you shortly.",
        },
      },
    ],
  },
  out_of_office: {
    slug: 'out_of_office',
    name: 'Out of Office',
    description: 'Auto-reply during off-hours so nobody is left waiting.',
    trigger_type: 'new_message_received',
    trigger_config: {},
    steps: [
      {
        step_type: 'condition',
        step_config: {
          subject: 'time_of_day',
          operand: '18:00-09:00',
        },
      },
      {
        step_type: 'send_message',
        step_config: {
          text: 'Thanks for your message! Our team is offline right now (9am–6pm) and will reply first thing tomorrow.',
        },
        parent_index: 0,
        branch: 'yes',
      },
    ],
  },
  lead_qualifier: {
    slug: 'lead_qualifier',
    name: 'Buyer Lead Qualifier',
    description:
      'Ask budget, BHK configuration, location, and timeline to qualify inbound property leads.',
    trigger_type: 'keyword_match',
    trigger_config: {
      keywords: [
        'pricing',
        'bhk',
        'budget',
        'flat',
        'villa',
        'property',
        'brochure',
        'visit',
      ],
      match_type: 'contains',
    },
    steps: [
      {
        step_type: 'send_message',
        step_config: {
          text: 'Great — happy to share project details and pricing! Quick question: what budget range, BHK configuration (e.g. 2BHK, 3BHK), preferred location, and possession timeline are you looking for?',
        },
      },
      {
        step_type: 'wait',
        step_config: { amount: 10, unit: 'minutes' },
      },
      {
        step_type: 'assign_conversation',
        step_config: { mode: 'round_robin' },
      },
    ],
  },
  follow_up_reminder: {
    slug: 'follow_up_reminder',
    name: 'Follow-up Reminder',
    description: 'Send a nudge if a contact has not replied within 20 hours.',
    trigger_type: 'new_message_received',
    trigger_config: {},
    steps: [
      {
        step_type: 'wait',
        step_config: { amount: 20, unit: 'hours' },
      },
      {
        step_type: 'send_message',
        step_config: {
          text: 'Just circling back — did you have any other questions for us? Happy to help!',
          fallback_template_name: 're_engage_checkin',
          fallback_template_language: 'en_US',
        },
      },
    ],
  },
  sla_breach_notify: {
    slug: 'sla_breach_notify',
    name: 'SLA Breach Alert (Internal)',
    description:
      'Notify admins internally when an agent misses the WhatsApp response SLA.',
    trigger_type: 'sla_breach',
    trigger_config: { threshold_minutes: 30 },
    steps: [
      {
        step_type: 'notify_team',
        step_config: {
          target: 'admins',
          title: 'SLA breach: {{contact_name}} waiting {{breach_minutes}} min',
          body: 'Assigned to {{agent_name}}. Open inbox to reply quickly.',
        },
      },
    ],
  },
  stale_lead_notify: {
    slug: 'stale_lead_notify',
    name: 'Stale Lead Alert (Internal)',
    description:
      'Notify the assigned agent and admins with a follow-up task when a lead goes cold for 48h.',
    trigger_type: 'stale_lead',
    trigger_config: {},
    steps: [
      {
        step_type: 'notify_team',
        step_config: {
          target: 'both',
          title: 'Stale lead: {{contact_name}} (48h+ no activity)',
          body: 'Follow up with {{contact_name}} before the lead goes cold.',
          create_task: true,
        },
      },
    ],
  },
};

export function getTemplate(slug: string): AutomationTemplateDefinition | null {
  return AUTOMATION_TEMPLATES[slug as TemplateSlug] ?? null;
}
