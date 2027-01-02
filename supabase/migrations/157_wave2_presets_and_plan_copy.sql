-- =============================================================================
-- 157_wave2_presets_and_plan_copy.sql
--
-- Wave 2 idempotent preset & plan-copy upgrades (never deletes or overwrites
-- existing tenant customizations):
--   1. Extends `public.seed_re_presets_for_account(p_account_id, p_user_id)`
--      with 3 Meta-valid interactive quick replies (`kind = 'interactive'`):
--        - ⚡ Quick Requirements Poll
--        - 🗓️ Schedule Visit Slot
--        - 🏠 Property Interest Check
--      Guarded per-title with `WHERE NOT EXISTS`, and preserves strict
--      `service_role`-only EXECUTE grants.
--   2. Refreshes `public.plan_configs.description` ONLY where rows still match
--      the original generic SaaS wording, preserving any custom copy edited in
--      Super Admin.
--
-- Idempotent — safe to re-run.
-- =============================================================================

-- 1. Update seed_re_presets_for_account with 3 interactive quick replies
CREATE OR REPLACE FUNCTION public.seed_re_presets_for_account(
  p_account_id UUID,
  p_user_id    UUID
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pipeline_id  UUID;
  v_auto_24h     UUID;
  v_auto_2h      UUID;
  v_auto_noshow  UUID;
  v_auto_sla     UUID;
  v_auto_stale   UUID;
  v_flow_id      UUID;
  v_cost_qr_id   UUID;
BEGIN
  -- --------------------------------------------------------
  -- A. Default Pipeline & Stages (if account has none)
  -- --------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM public.pipelines WHERE account_id = p_account_id) THEN
    INSERT INTO public.pipelines (account_id, user_id, name)
    VALUES (p_account_id, p_user_id, 'Real Estate')
    RETURNING id INTO v_pipeline_id;

    INSERT INTO public.pipeline_stages (pipeline_id, name, position, color)
    VALUES
      (v_pipeline_id, 'New',                  0, '#3b82f6'),
      (v_pipeline_id, 'Contacted',            1, '#8b5cf6'),
      (v_pipeline_id, 'Site Visit',           2, '#ec4899'),
      (v_pipeline_id, 'Negotiation',          3, '#f59e0b'),
      (v_pipeline_id, 'Booking / Token Paid', 4, '#10b981');
  END IF;

  -- --------------------------------------------------------
  -- B. Site-Visit & Escalation Automations (per-trigger idempotent)
  -- --------------------------------------------------------
  IF NOT EXISTS (
    SELECT 1 FROM public.automations
    WHERE account_id = p_account_id AND trigger_type = 'visit_reminder_24h'
  ) THEN
    INSERT INTO public.automations (account_id, user_id, name, description, trigger_type, is_active)
    VALUES (p_account_id, p_user_id, 'T-24h Visit Confirmation', 'Sent 24 hours before a scheduled site visit.', 'visit_reminder_24h', TRUE)
    RETURNING id INTO v_auto_24h;

    INSERT INTO public.automation_steps (automation_id, step_type, step_config, position)
    VALUES (
      v_auto_24h,
      'send_message',
      jsonb_build_object(
        'text', 'Hi {{name}}, just confirming your site visit tomorrow at {{scheduled_at}} for {{property_title}}. Reply CONFIRM to confirm or RESCHEDULE if you need another slot.',
        'fallback_template_name', 'site_visit_reminder',
        'fallback_template_language', 'en_US',
        'fallback_template_params', jsonb_build_array('{{name}}', '{{property_title}}', '{{scheduled_at}}')
      ),
      0
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.automations
    WHERE account_id = p_account_id AND trigger_type = 'visit_reminder_2h'
  ) THEN
    INSERT INTO public.automations (account_id, user_id, name, description, trigger_type, is_active)
    VALUES (p_account_id, p_user_id, 'T-2h Visit Reminder', 'Sent 2 hours before a confirmed site visit.', 'visit_reminder_2h', TRUE)
    RETURNING id INTO v_auto_2h;

    INSERT INTO public.automation_steps (automation_id, step_type, step_config, position)
    VALUES (
      v_auto_2h,
      'send_message',
      jsonb_build_object(
        'text', 'Hi {{name}}, a quick reminder about your site visit in 2 hours for {{property_title}}. {{#if maps_url}}Location: {{maps_url}}. {{/if}}{{#if pickup_required}}Our agent will pick you up from {{pickup_location}} at {{pickup_time}}. {{/if}}See you soon!',
        'fallback_template_name', 'site_visit_reminder',
        'fallback_template_language', 'en_US',
        'fallback_template_params', jsonb_build_array('{{name}}', '{{property_title}}', '{{scheduled_at}}')
      ),
      0
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.automations
    WHERE account_id = p_account_id AND trigger_type = 'visit_no_show'
  ) THEN
    INSERT INTO public.automations (account_id, user_id, name, description, trigger_type, is_active)
    VALUES (p_account_id, p_user_id, 'No-show Recovery', 'Sent when a pending visit passes its scheduled time without confirmation.', 'visit_no_show', TRUE)
    RETURNING id INTO v_auto_noshow;

    INSERT INTO public.automation_steps (automation_id, step_type, step_config, position)
    VALUES (
      v_auto_noshow,
      'send_message',
      jsonb_build_object(
        'text', 'Hi {{name}}, it looks like we missed you for the site visit at {{property_title}}. Reply with a convenient time if you would like to reschedule!',
        'fallback_template_name', 'lead_welcome_followup',
        'fallback_template_language', 'en_US',
        'fallback_template_params', jsonb_build_array('{{name}}', '{{property_title}}')
      ),
      0
    );
  END IF;

  -- Inactive internal escalation recipes (notify_team — never texts the buyer)
  IF NOT EXISTS (
    SELECT 1 FROM public.automations
    WHERE account_id = p_account_id AND trigger_type = 'sla_breach'
  ) THEN
    INSERT INTO public.automations (account_id, user_id, name, description, trigger_type, trigger_config, is_active)
    VALUES (
      p_account_id,
      p_user_id,
      'No WhatsApp reply in 30 min → notify admins',
      'Internal escalation when an agent misses the response SLA.',
      'sla_breach',
      '{"threshold_minutes": 30}'::jsonb,
      FALSE
    )
    RETURNING id INTO v_auto_sla;

    INSERT INTO public.automation_steps (automation_id, step_type, step_config, position)
    VALUES (
      v_auto_sla,
      'notify_team',
      jsonb_build_object(
        'target', 'admins',
        'title', 'SLA breach: {{contact_name}} waiting {{breach_minutes}} min',
        'body', 'Assigned to {{agent_name}}. Open inbox to reply promptly.'
      ),
      0
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.automations
    WHERE account_id = p_account_id AND trigger_type = 'stale_lead'
  ) THEN
    INSERT INTO public.automations (account_id, user_id, name, description, trigger_type, is_active)
    VALUES (
      p_account_id,
      p_user_id,
      'Lead inactive for 48h → escalate',
      'Internal escalation and task creation for leads stuck in early stages for 2+ days.',
      'stale_lead',
      FALSE
    )
    RETURNING id INTO v_auto_stale;

    INSERT INTO public.automation_steps (automation_id, step_type, step_config, position)
    VALUES (
      v_auto_stale,
      'notify_team',
      jsonb_build_object(
        'target', 'both',
        'title', 'Stale lead: {{contact_name}} (48h+ no activity)',
        'body', 'Follow up with {{contact_name}} before the lead goes cold.',
        'create_task', TRUE
      ),
      0
    );
  END IF;

  -- --------------------------------------------------------
  -- C. Default Qualifier Flow (draft, first_inbound_message)
  -- --------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM public.flows WHERE account_id = p_account_id) THEN
    INSERT INTO public.flows (account_id, user_id, name, description, trigger_type, status, entry_node_id)
    VALUES (
      p_account_id,
      p_user_id,
      'Real Estate Qualifier (Auto)',
      'Automatically qualify first-time WhatsApp buyers with budget, BHK, and location.',
      'first_inbound_message',
      'draft',
      'start'
    )
    RETURNING id INTO v_flow_id;

    INSERT INTO public.flow_nodes (flow_id, node_key, node_type, config)
    VALUES
      (v_flow_id, 'start',            'start',                '{"next_node_key": "welcome"}'::jsonb),
      (v_flow_id, 'welcome',          'collect_input',        '{"prompt_text": "Namaste {{vars.name}}! Thanks for reaching out. What is your target budget? (e.g. 85L, 1.5 Cr)", "var_key": "budget", "next_node_key": "capture_budget"}'::jsonb),
      (v_flow_id, 'capture_budget',   'update_contact_field', '{"field": "custom:lead_details.budget_max", "value": "{{vars.budget}}", "next_node_key": "ask_bhk"}'::jsonb),
      (v_flow_id, 'ask_bhk',          'send_buttons',         '{"text": "Which configuration are you looking for?", "buttons": [{"reply_id": "1BHK", "title": "1BHK", "next_node_key": "capture_bhk"}, {"reply_id": "2BHK", "title": "2BHK", "next_node_key": "capture_bhk"}, {"reply_id": "3BHK", "title": "3BHK", "next_node_key": "capture_bhk"}]}'::jsonb),
      (v_flow_id, 'capture_bhk',      'update_contact_field', '{"field": "custom:lead_details.configuration_preference", "value": "{{vars.__last_interactive_reply_id}}", "next_node_key": "ask_location"}'::jsonb),
      (v_flow_id, 'ask_location',     'collect_input',        '{"prompt_text": "Got it. Which locality or project are you interested in?", "var_key": "location", "next_node_key": "capture_location"}'::jsonb),
      (v_flow_id, 'capture_location', 'update_contact_field', '{"field": "custom:lead_details.location_preference", "value": "{{vars.location}}", "next_node_key": "closing"}'::jsonb),
      (v_flow_id, 'closing',          'send_message',         '{"text": "Thank you! Our property advisor is matching options for you and will connect shortly.", "next_node_key": "handoff"}'::jsonb),
      (v_flow_id, 'handoff',          'handoff',              '{"note": "Qualified buyer — budget={{vars.budget}}, config={{vars.__last_interactive_reply_id}}, location={{vars.location}}."}'::jsonb);
  END IF;

  -- --------------------------------------------------------
  -- D. Lead Tags (priority, all canonical channels, stage/persona)
  -- --------------------------------------------------------
  INSERT INTO public.tags (account_id, user_id, name, color)
  SELECT p_account_id, p_user_id, v.name, v.color
  FROM (
    VALUES
      -- Priority signal
      ('🔥 Hot',           '#ef4444'),
      ('🟡 Warm',          '#f59e0b'),
      ('🔵 Cold',          '#3b82f6'),
      -- Lead sources (aligned with KNOWN_LEAD_SOURCES)
      ('99acres',          '#16a34a'),
      ('MagicBricks',      '#dc2626'),
      ('Housing.com',      '#7c3aed'),
      ('NoBroker',         '#0284c7'),
      ('JustDial',         '#ea580c'),
      ('MetaLeadAds',      '#1d4ed8'),
      ('Meta CTWA',        '#0284c7'),
      ('Channel Partner',  '#0f766e'),
      ('Hoarding / QR',    '#6d28d9'),
      ('Gmail',            '#b91c1c'),
      ('Walk-in',          '#0d9488'),
      ('Referral',         '#d97706'),
      ('Meta Ads',         '#2563eb'),
      ('Google Ads',       '#16a34a'),
      ('Manual Entry',     '#6b7280'),
      -- Stage / persona supplements
      ('Site Visit Done',  '#10b981'),
      ('Docs Requested',   '#8b5cf6'),
      ('Loan Inquiry',     '#f97316'),
      ('Not Responding',   '#991b1b'),
      ('Not Interested',   '#374151'),
      ('Investor',         '#0891b2'),
      ('NRI',              '#4f46e5')
  ) AS v(name, color)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.tags t
    WHERE t.account_id = p_account_id AND lower(t.name) = lower(v.name)
  );

  -- --------------------------------------------------------
  -- E. Custom Fields (only when account has none)
  -- --------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM public.custom_fields WHERE account_id = p_account_id) THEN
    INSERT INTO public.custom_fields (account_id, user_id, field_name, field_type, field_options)
    VALUES
      (
        p_account_id, p_user_id, 'Loan Pre-approval', 'select',
        '["Not Applied","Applied","Pre-approved","Sanctioned","Not Required"]'::jsonb
      ),
      (
        p_account_id, p_user_id, 'Decision Timeline', 'select',
        '["Immediate (0-30 days)","1-3 Months","3-6 Months","6+ Months"]'::jsonb
      ),
      (
        p_account_id, p_user_id, 'Alternate Contact', 'text',
        NULL
      );
  END IF;

  -- --------------------------------------------------------
  -- F. Quick Replies (per-title idempotent — text + interactive)
  -- --------------------------------------------------------
  INSERT INTO public.quick_replies (account_id, user_id, kind, title, content_text)
  SELECT p_account_id, p_user_id, 'text', v.title, v.content_text
  FROM (
    VALUES
      ('👋 Welcome – intro',
       'Namaste! Thank you for reaching out. I am {{agent_name}} from our team. Could you please share your property requirement — budget, location, and configuration? I will help you find the best options. 🏠'),
      ('📅 Schedule Site Visit',
       'Great! Would you like to schedule a site visit at your convenience? Please let me know your preferred date and time and I will confirm the appointment. We can also arrange pickup if needed.'),
      ('✅ Site Visit Confirmed',
       'Your site visit is confirmed! 📍 Property: {{property_title}} 📅 Date & Time: {{scheduled_at}}. Our representative will be there to assist you. See you soon!'),
      ('🔁 Post-Visit Follow-up',
       'Hi! Hope you enjoyed the site visit. Would you like to share your feedback or have any questions about the property? We are here to help you make the best decision. 😊'),
      ('💰 Negotiate / Best Price',
       'We understand budget is important. I have shared your query with the management and we will try to get you the best possible price. Could you let me know your final budget so we can explore options?'),
      ('📋 Document Checklist',
       'Here is the basic document checklist for booking: ✅ Aadhaar Card ✅ PAN Card ✅ 6 months bank statement ✅ Income proof (salary slips / ITR) ✅ Passport-size photographs. Let me know if you need help with any of these.'),
      ('🏦 Home Loan Assistance',
       'We work with leading banks and housing finance companies for home loans at competitive rates. Would you like us to connect you with our loan advisor? They will help you with eligibility, documentation, and quick approvals.'),
      ('💤 Keep in Touch (Not Ready)',
       'No worries at all! I will keep you updated whenever a property matching your requirement becomes available. Feel free to reach out any time. Thank you for your time! 🙏'),
      ('🔄 Reschedule Site Visit',
       'Hi! We noticed you missed your site visit today. No worries — it happens! Would you like to reschedule? Please let me know a convenient time and we will set it up right away.'),
      ('⚖️ RERA & Legal Info',
       'This project is RERA registered. You can verify the details on your state RERA portal (directory at https://rera.gov.in). For any legal due diligence queries feel free to ask — our legal team can assist.')
  ) AS v(title, content_text)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.quick_replies qr
    WHERE qr.account_id = p_account_id AND lower(qr.title) = lower(v.title)
  );

  -- Interactive quick replies (Meta reply buttons; title <= 20 chars)
  INSERT INTO public.quick_replies (account_id, user_id, kind, title, content_text, interactive_payload)
  SELECT p_account_id, p_user_id, 'interactive', v.title, v.content_text, v.interactive_payload
  FROM (
    VALUES
      (
        '⚡ Quick Requirements Poll',
        'To share the best matching properties, which configuration are you looking for?',
        '{"kind":"buttons","body":"To share the best matching properties, which configuration are you looking for?","buttons":[{"id":"req_2bhk","title":"2BHK"},{"id":"req_3bhk","title":"3BHK"},{"id":"req_4bhk_villa","title":"4BHK / Villa"}]}'::jsonb
      ),
      (
        '🗓️ Schedule Visit Slot',
        'When would you prefer to schedule a site visit? Tap an option below.',
        '{"kind":"buttons","body":"When would you prefer to schedule a site visit? Tap an option below.","buttons":[{"id":"slot_weekend","title":"This Weekend"},{"id":"slot_weekday_eve","title":"Weekday Evening"},{"id":"slot_call_first","title":"Call First"}]}'::jsonb
      ),
      (
        '🏠 Property Interest Check',
        'Hope the details helped! How would you like to proceed?',
        '{"kind":"buttons","body":"Hope the details helped! How would you like to proceed?","buttons":[{"id":"int_book_visit","title":"Book Site Visit"},{"id":"int_cost_sheet","title":"Send Cost Sheet"},{"id":"int_not_now","title":"Not Right Now"}]}'::jsonb
      )
  ) AS v(title, content_text, interactive_payload)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.quick_replies qr
    WHERE qr.account_id = p_account_id AND lower(qr.title) = lower(v.title)
  );

  -- Default Cost Sheet quick reply + link to account if unset
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts
    WHERE id = p_account_id AND cost_sheet_template_id IS NOT NULL
  ) THEN
    SELECT id INTO v_cost_qr_id
    FROM public.quick_replies
    WHERE account_id = p_account_id AND kind = 'cost_sheet'
    ORDER BY created_at ASC
    LIMIT 1;

    IF v_cost_qr_id IS NULL THEN
      INSERT INTO public.quick_replies (account_id, user_id, kind, title, content_text)
      VALUES (
        p_account_id,
        p_user_id,
        'cost_sheet',
        'Default Cost Sheet',
        E'🏠 *Property Details*\nTitle: {{property_title}}\nLocation: {{location}}\nPrice: {{price}}\nType: {{property_type}} | {{configuration}}\nRERA: {{rera_id}}\nBuilder: {{builder_name}}\nPossession: {{possession_status}}\nArea: {{carpet_area}} sq ft\n\n💰 *Your Budget*\n{{budget_min}} – {{budget_max}}\n\n📞 *Your Agent*\n{{agent_name}} – {{agent_phone}}\n\nReply to schedule a visit or ask any questions!'
      )
      RETURNING id INTO v_cost_qr_id;
    END IF;

    UPDATE public.accounts
    SET cost_sheet_template_id = v_cost_qr_id
    WHERE id = p_account_id AND cost_sheet_template_id IS NULL;
  END IF;

  -- --------------------------------------------------------
  -- G. Lost Reasons (only when account has none)
  -- --------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM public.lost_reasons WHERE account_id = p_account_id) THEN
    INSERT INTO public.lost_reasons (account_id, label, position)
    VALUES
      (p_account_id, 'Budget mismatch',              0),
      (p_account_id, 'Bought elsewhere',             1),
      (p_account_id, 'Not responding',               2),
      (p_account_id, 'Location / property mismatch', 3),
      (p_account_id, 'Loan rejected',                4),
      (p_account_id, 'Just browsing',                5),
      (p_account_id, 'Project delayed',              6),
      (p_account_id, 'Other',                        7);
  END IF;
END;
$$;

ALTER FUNCTION public.seed_re_presets_for_account(UUID, UUID) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.seed_re_presets_for_account(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seed_re_presets_for_account(UUID, UUID) TO service_role;

-- 2. Refresh default plan_configs descriptions only if untouched from legacy copy
UPDATE public.plan_configs
SET description = 'Essential WhatsApp inbox, RERA inventory, and AI drafts for growing brokerages.'
WHERE id = 'starter'
  AND description = 'Essential WhatsApp inbox and AI drafts for small teams.';

UPDATE public.plan_configs
SET description = 'Automated WhatsApp flows, broadcasts, AI auto-reply, and social publishing for real estate teams.'
WHERE id = 'growth'
  AND description = 'Automated WhatsApp flows, broadcasts, AI auto-reply, and social publishing.';

UPDATE public.plan_configs
SET description = 'Full brokerage scale with API access, higher limits, and priority operations.'
WHERE id = 'pro'
  AND description = 'Full platform scale with API access, higher limits, and priority operations.';
