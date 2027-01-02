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
  | 'stale_lead_notify'
  | 'new_lead_team_alert'
  | 'ctwa_instant_welcome'
  | 'hot_lead_escalation'
  | 'agent_assigned_notice'
  | 'brochure_keyword_reply';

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
  new_lead_team_alert: {
    slug: 'new_lead_team_alert',
    name: 'New Lead Team Alert (Internal)',
    description:
      'Alert the assigned agent and create a quick follow-up task whenever a new lead enters the CRM.',
    trigger_type: 'new_contact_created',
    trigger_config: {},
    steps: [
      {
        step_type: 'notify_team',
        step_config: {
          target: 'assigned_agent',
          title: 'New lead: {{contact_name}}',
          body: 'Reach out promptly while buyer intent is fresh.',
          create_task: true,
        },
      },
    ],
  },
  ctwa_instant_welcome: {
    slug: 'ctwa_instant_welcome',
    name: 'Instant Ad / Portal Lead Welcome',
    description:
      'Immediately greet newly created leads from portals or Meta ads with a welcome template fallback.',
    trigger_type: 'new_contact_created',
    trigger_config: {},
    steps: [
      {
        step_type: 'send_message',
        step_config: {
          text: 'Hi! Thank you for your property inquiry. Could you share your preferred BHK configuration and budget range so our advisor can send matching options?',
          fallback_template_name: 'lead_welcome_followup',
          fallback_template_language: 'en_US',
        },
      },
    ],
  },
  hot_lead_escalation: {
    slug: 'hot_lead_escalation',
    name: 'Hot Lead Admin Escalation (Internal)',
    description:
      'Notify admins and create a high-priority task when a lead receives a hot/VIP tag. Select the trigger tag before activating.',
    trigger_type: 'tag_added',
    trigger_config: {},
    steps: [
      {
        step_type: 'notify_team',
        step_config: {
          target: 'admins',
          title: 'Hot lead flagged: {{contact_name}}',
          body: 'Check budget and assign a senior advisor immediately.',
          create_task: true,
        },
      },
    ],
  },
  agent_assigned_notice: {
    slug: 'agent_assigned_notice',
    name: 'Agent Assignment Notice (Internal)',
    description:
      'Notify the assigned agent with a follow-up task whenever a conversation is assigned to them.',
    trigger_type: 'conversation_assigned',
    trigger_config: {},
    steps: [
      {
        step_type: 'notify_team',
        step_config: {
          target: 'assigned_agent',
          title: 'Conversation assigned: {{contact_name}}',
          body: 'Please open the inbox and respond within SLA.',
          create_task: true,
        },
      },
    ],
  },
  brochure_keyword_reply: {
    slug: 'brochure_keyword_reply',
    name: 'Brochure / RERA Keyword Reply',
    description:
      'Auto-reply when a buyer asks for brochure, floorplan, or RERA details.',
    trigger_type: 'keyword_match',
    trigger_config: {
      keywords: ['brochure', 'floorplan', 'rera'],
      match_type: 'contains',
    },
    steps: [
      {
        step_type: 'send_message',
        step_config: {
          text: 'Sure! Sharing our latest project brochure, floor plans, and RERA details shortly. Let us know which configuration you prefer (e.g. 2BHK, 3BHK).',
          fallback_template_name: 'property_brochure_followup',
          fallback_template_language: 'en_US',
        },
      },
    ],
  },
};

export function getTemplate(slug: string): AutomationTemplateDefinition | null {
  return AUTOMATION_TEMPLATES[slug as TemplateSlug] ?? null;
}
