/**
 * Starter flow templates.
 *
 * Three pre-canned flows users can clone with one click instead of
 * building from scratch. Each template is a plain JS object describing
 * the same shape `/api/flows` PUT accepts — name, trigger config,
 * entry_node_id, fallback_policy, nodes[] — keyed by a stable
 * `slug`.
 *
 * The clone path (`/api/flows` POST with `template_slug`) creates a
 * NEW flow_row + flow_nodes rows for the user. `node_key`s are kept
 * verbatim (they're stable strings, not UUIDs, so cloning never
 * needs to rewrite edge references).
 *
 * Choosing a single static module over a DB-backed gallery for v1
 * because: (a) the set is small and changes with code releases, not
 * data; (b) keeps templates portable across self-hosted instances
 * without migrations; (c) editing in source is the lowest-friction
 * way to add the next template.
 */

import type {
  CollectInputNodeConfig,
  ConditionNodeConfig,
  HandoffNodeConfig,
  KeywordTriggerConfig,
  SendButtonsNodeConfig,
  SendListNodeConfig,
  SendMessageNodeConfig,
  StartNodeConfig,
} from './types';

export type FlowTemplateNodeType =
  | 'start'
  | 'send_message'
  | 'send_buttons'
  | 'send_list'
  | 'collect_input'
  | 'condition'
  | 'set_tag'
  | 'update_contact_field'
  | 'handoff'
  | 'end';

export interface FlowTemplateNode {
  node_key: string;
  node_type: FlowTemplateNodeType;
  config:
    | StartNodeConfig
    | SendMessageNodeConfig
    | SendButtonsNodeConfig
    | SendListNodeConfig
    | CollectInputNodeConfig
    | ConditionNodeConfig
    | HandoffNodeConfig
    | Record<string, unknown>;
}

export interface FlowTemplate {
  slug: string;
  name: string;
  description: string;
  /** Used by the gallery to surface a relevant icon. lucide-react name. */
  icon: 'MessageSquare' | 'HelpCircle' | 'UserPlus';
  trigger_type: 'keyword' | 'first_inbound_message' | 'manual';
  trigger_config: KeywordTriggerConfig | Record<string, unknown>;
  entry_node_id: string;
  nodes: FlowTemplateNode[];
}

// ============================================================
// 1. Project Inquiry Menu — routes inbound buyers to sales or site visits
// ============================================================
const WELCOME_MENU: FlowTemplate = {
  slug: 'welcome_menu',
  name: 'Project Inquiry Menu',
  description:
    'Greet prospective buyers who message a keyword and route them to Book a Site Visit or Request Brochure & Pricing.',
  icon: 'MessageSquare',
  trigger_type: 'keyword',
  trigger_config: {
    keywords: ['hi', 'hello', 'property', 'visit', 'tour'],
    match_type: 'contains',
  },
  entry_node_id: 'start',
  nodes: [
    {
      node_key: 'start',
      node_type: 'start',
      config: { next_node_key: 'welcome' },
    },
    {
      node_key: 'welcome',
      node_type: 'send_buttons',
      config: {
        text: 'Hi! 👋 Thanks for your interest in our residential projects. How can our property advisory team help you today?',
        footer_text: 'Tap an option below to continue.',
        buttons: [
          {
            reply_id: 'site_visit',
            title: 'Book Site Visit',
            next_node_key: 'visit_handoff',
          },
          {
            reply_id: 'brochure_price',
            title: 'Brochure & Pricing',
            next_node_key: 'brochure_handoff',
          },
        ],
      } as SendButtonsNodeConfig,
    },
    {
      node_key: 'visit_handoff',
      node_type: 'handoff',
      config: {
        note: 'Buyer requested a site visit — confirm preferred date, time, and pickup location.',
      } as HandoffNodeConfig,
    },
    {
      node_key: 'brochure_handoff',
      node_type: 'handoff',
      config: {
        note: 'Buyer requested project brochure and price sheet — share PDF brochure and floor plans.',
      } as HandoffNodeConfig,
    },
  ],
};

// ============================================================
// 2. Brochure & Price Sheet FAQ — automated project answers
// ============================================================
const FAQ_BOT: FlowTemplate = {
  slug: 'faq_bot',
  name: 'Brochure & Price Sheet',
  description:
    'Answer common buyer questions automatically — floor plans, starting prices, RERA details, or connect with an advisor.',
  icon: 'HelpCircle',
  trigger_type: 'keyword',
  trigger_config: {
    keywords: ['brochure', 'price', 'rera', 'floorplan', 'info'],
    match_type: 'contains',
  },
  entry_node_id: 'start',
  nodes: [
    {
      node_key: 'start',
      node_type: 'start',
      config: { next_node_key: 'topics' },
    },
    {
      node_key: 'topics',
      node_type: 'send_list',
      config: {
        text: 'What project information would you like to view?',
        button_label: 'View details',
        sections: [
          {
            title: 'Project Details',
            rows: [
              {
                reply_id: 'pricing',
                title: 'Price & Payment Plan',
                next_node_key: 'answer_pricing',
              },
              {
                reply_id: 'rera',
                title: 'RERA & Possession',
                next_node_key: 'answer_rera',
              },
              {
                reply_id: 'visit_hours',
                title: 'Site Visit Timings',
                next_node_key: 'answer_hours',
              },
            ],
          },
          {
            title: 'Speak with Team',
            rows: [
              {
                reply_id: 'advisor',
                title: 'Talk to an Advisor',
                next_node_key: 'human_handoff',
              },
            ],
          },
        ],
      } as SendListNodeConfig,
    },
    {
      node_key: 'answer_hours',
      node_type: 'send_message',
      config: {
        text: 'Our experience center and sample flats are open daily from 10:00 AM to 7:00 PM, including weekends. Complimentary cab pickup is available on request.',
        next_node_key: 'end',
      } as SendMessageNodeConfig,
    },
    {
      node_key: 'answer_pricing',
      node_type: 'send_message',
      config: {
        text: 'We offer 2BHK, 3BHK, and 4BHK residences with flexible construction-linked payment plans. Reply with your preferred configuration to receive the latest cost sheet.',
        next_node_key: 'end',
      } as SendMessageNodeConfig,
    },
    {
      node_key: 'answer_rera',
      node_type: 'send_message',
      config: {
        text: 'All our active projects are RERA-registered with transparent possession timelines. Reply with the project name and our advisor will send the RERA certificate and brochure.',
        next_node_key: 'end',
      } as SendMessageNodeConfig,
    },
    {
      node_key: 'human_handoff',
      node_type: 'handoff',
      config: {
        note: 'Buyer asked to speak with a property advisor from the Brochure & Price Sheet flow.',
      } as HandoffNodeConfig,
    },
    {
      node_key: 'end',
      node_type: 'end',
      config: {},
    },
  ],
};

// ============================================================
// 3. Site Visit & Buyer Qualifier — collect_input chain, ends in a handoff
// ============================================================
const LEAD_CAPTURE: FlowTemplate = {
  slug: 'lead_capture',
  name: 'Site Visit & Buyer Qualifier',
  description:
    'Qualify first-time buyers by capturing name, budget, preferred BHK, and location, then hand off to a sales advisor.',
  icon: 'UserPlus',
  trigger_type: 'first_inbound_message',
  trigger_config: {},
  entry_node_id: 'start',
  nodes: [
    {
      node_key: 'start',
      node_type: 'start',
      config: { next_node_key: 'intro' },
    },
    {
      node_key: 'intro',
      node_type: 'send_message',
      config: {
        text: "Welcome! 👋 I'll ask a few quick questions so our property advisor can match you with the right homes.",
        next_node_key: 'ask_name',
      } as SendMessageNodeConfig,
    },
    {
      node_key: 'ask_name',
      node_type: 'collect_input',
      config: {
        prompt_text: 'May I know your good name?',
        var_key: 'name',
        next_node_key: 'ask_budget_bhk',
      } as CollectInputNodeConfig,
    },
    {
      node_key: 'ask_budget_bhk',
      node_type: 'collect_input',
      config: {
        prompt_text:
          'Thanks {{vars.name}}! What is your target budget (e.g. 85L, 1.5 Cr)?',
        var_key: 'budget',
        next_node_key: 'capture_budget',
      } as CollectInputNodeConfig,
    },
    {
      node_key: 'capture_budget',
      node_type: 'update_contact_field',
      config: {
        field: 'custom:lead_details.budget_max',
        value: '{{vars.budget}}',
        next_node_key: 'ask_bhk',
      },
    },
    {
      node_key: 'ask_bhk',
      node_type: 'send_buttons',
      config: {
        text: 'Which configuration are you looking for?',
        buttons: [
          {
            reply_id: '1BHK',
            title: '1BHK',
            next_node_key: 'capture_bhk',
          },
          {
            reply_id: '2BHK',
            title: '2BHK',
            next_node_key: 'capture_bhk',
          },
          {
            reply_id: '3BHK',
            title: '3BHK',
            next_node_key: 'capture_bhk',
          },
        ],
      } as SendButtonsNodeConfig,
    },
    {
      node_key: 'capture_bhk',
      node_type: 'update_contact_field',
      config: {
        field: 'custom:lead_details.configuration_preference',
        value: '{{vars.__last_interactive_reply_id}}',
        next_node_key: 'ask_location',
      },
    },
    {
      node_key: 'ask_location',
      node_type: 'collect_input',
      config: {
        prompt_text:
          'Almost done — which locality or project are you interested in?',
        var_key: 'location',
        next_node_key: 'capture_location',
      } as CollectInputNodeConfig,
    },
    {
      node_key: 'capture_location',
      node_type: 'update_contact_field',
      config: {
        field: 'custom:lead_details.location_preference',
        value: '{{vars.location}}',
        next_node_key: 'closing',
      },
    },
    {
      node_key: 'closing',
      node_type: 'send_message',
      config: {
        text: 'Thank you {{vars.name}}! Our property advisor is reviewing matching options and will connect with you shortly.',
        next_node_key: 'handoff',
      } as SendMessageNodeConfig,
    },
    {
      node_key: 'handoff',
      node_type: 'handoff',
      config: {
        note: 'Qualified buyer — name={{vars.name}}, budget={{vars.budget}}, config={{vars.__last_interactive_reply_id}}, location={{vars.location}}.',
      } as HandoffNodeConfig,
    },
  ],
};

// ============================================================
// Registry
// ============================================================

const TEMPLATES: Record<string, FlowTemplate> = {
  welcome_menu: WELCOME_MENU,
  faq_bot: FAQ_BOT,
  lead_capture: LEAD_CAPTURE,
};

export function getFlowTemplate(slug: string): FlowTemplate | null {
  return TEMPLATES[slug] ?? null;
}

export function listFlowTemplates(): FlowTemplate[] {
  return Object.values(TEMPLATES);
}
