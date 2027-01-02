-- =============================================================================
-- 156_preset_modernization.sql
--
-- Addresses preset audit findings safely & idempotently without mutating or
-- deleting existing tenant data:
--   1. Expands `notifications_type_check` to include 'sla_breach' and
--      'stale_lead' so internal escalation steps emit accurate types.
--   2. Upgrades `public.broadcast_templates` with `sample_values`, `buttons`,
--      and `footer_text`, and normalizes the 5 seeded global blueprint rows
--      to Meta-valid snake_case names, realistic Indian sample values, and
--      accurate categories (`re_engage_checkin` -> 'Marketing').
--   3. Moves all real-estate preset seeding (pipeline + canonical stages,
--      cost sheet default template, site-visit automations with 24h fallback
--      template & CONFIRM/RESCHEDULE / maps_url, inactive notify_team
--      escalation recipes, updated qualifier flow, synced source tags,
--      modernized custom fields, quick replies, and lost reasons) into
--      `public.seed_re_presets_for_account(p_account_id, p_user_id)` with
--      per-item idempotency guards.
--   4. Simplifies `public.handle_new_user()` so future auth/billing edits
--      cannot accidentally drop RE presets, and sets default
--      `auto_round_robin_on_ingest: true` on new accounts.
--
-- Idempotent — safe to re-run.
-- =============================================================================

-- 1. Expand notifications.type CHECK constraint
DO $$
DECLARE
  r record;
BEGIN
  IF to_regclass('public.notifications') IS NOT NULL THEN
    FOR r IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.notifications'::regclass
        AND contype = 'c'
        AND (
          conname = 'notifications_type_check'
          OR pg_get_constraintdef(oid) LIKE '%conversation_assigned%'
        )
    LOOP
      EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT %I', r.conname);
    END LOOP;

    ALTER TABLE public.notifications
      ADD CONSTRAINT notifications_type_check
      CHECK (type IN (
        'conversation_assigned',
        'property_viewed',
        'visit_outcome',
        're_engage_due',
        'cp_lead_registered',
        'weekly_report',
        'sla_breach',
        'stale_lead'
      ));
  END IF;
END
$$;

-- 2. Upgrade broadcast_templates to Meta-valid blueprints with real samples
ALTER TABLE public.broadcast_templates
  ADD COLUMN IF NOT EXISTS sample_values JSONB,
  ADD COLUMN IF NOT EXISTS buttons JSONB,
  ADD COLUMN IF NOT EXISTS footer_text TEXT;

-- Update legacy rows in place (non-destructive if already migrated).
UPDATE public.broadcast_templates
SET
  name = 'diwali_property_offer',
  language = 'en_US',
  category = 'Marketing',
  body_text = 'Hi {{1}}, this Diwali we have curated a festive property offer on {{2}} starting at {{3}}. Reply YES to schedule your priority site visit!',
  footer_text = 'Reply STOP to opt out',
  sample_values = '{"body": ["Rahul", "Skyline Residency", "Rs. 95 Lakhs"]}'::jsonb
WHERE name = 'Diwali Offer 🪔';

UPDATE public.broadcast_templates
SET
  name = 'new_project_launch',
  language = 'en_US',
  category = 'Marketing',
  body_text = 'Hi {{1}}, {{2}} in {{3}} is now open for priority bookings. {{4}} residences starting at {{5}} (RERA: {{6}}). Reply YES to book a site visit.',
  footer_text = 'Reply STOP to opt out',
  sample_values = '{"body": ["Rahul", "Skyline Residency", "Noida Sector 62", "3BHK", "Rs. 1.25 Cr", "UPRERAPRJ12345"]}'::jsonb
WHERE name = 'New Project Launch 🏠';

UPDATE public.broadcast_templates
SET
  name = 'price_drop_alert',
  language = 'en_US',
  category = 'Marketing',
  body_text = 'Hi {{1}}, price update on {{2}} ({{3}}, {{4}}): now starting at {{5}}, previously {{6}}. Reply YES for the updated cost sheet!',
  footer_text = 'Reply STOP to opt out',
  sample_values = '{"body": ["Rahul", "Skyline Residency", "3BHK", "Sector 62", "Rs. 92 Lakhs", "Rs. 98 Lakhs"]}'::jsonb
WHERE name = 'Price Drop Alert 📉';

UPDATE public.broadcast_templates
SET
  name = 're_engage_checkin',
  language = 'en_US',
  category = 'Marketing',
  body_text = 'Hi {{1}}, checking in on your property search in {{2}}. We have new units available at {{3}}. Reply YES if you would like updated pricing.',
  footer_text = 'Reply STOP to opt out',
  sample_values = '{"body": ["Rahul", "Noida Sector 62", "Skyline Residency"]}'::jsonb
WHERE name = 'Re-Engagement Check-In';

UPDATE public.broadcast_templates
SET
  name = 'post_visit_thankyou',
  language = 'en_US',
  category = 'Utility',
  body_text = 'Thank you for visiting {{2}}, {{1}}! Sharing our team contact for any floor plan or payment schedule questions on {{3}}.',
  footer_text = NULL,
  sample_values = '{"body": ["Rahul", "Skyline Residency", "Tower B 3BHK"]}'::jsonb
WHERE name = 'Post-Visit Thank You';

-- Remove legacy non-emoji duplicate rows inserted manually on older dev DBs
DELETE FROM public.broadcast_templates
WHERE name IN ('Diwali Offer', 'New Project Launch', 'Price Drop Alert');

-- Ensure all 5 canonical global rows exist on clean replays
INSERT INTO public.broadcast_templates (name, language, category, body_text, footer_text, sample_values, tags)
SELECT v.name, v.language, v.category, v.body_text, v.footer_text, v.sample_values, v.tags
FROM (
  VALUES
    (
      'diwali_property_offer',
      'en_US',
      'Marketing',
      'Hi {{1}}, this Diwali we have curated a festive property offer on {{2}} starting at {{3}}. Reply YES to schedule your priority site visit!',
      'Reply STOP to opt out',
      '{"body": ["Rahul", "Skyline Residency", "Rs. 95 Lakhs"]}'::jsonb,
      ARRAY['real-estate', 'festival']
    ),
    (
      'new_project_launch',
      'en_US',
      'Marketing',
      'Hi {{1}}, {{2}} in {{3}} is now open for priority bookings. {{4}} residences starting at {{5}} (RERA: {{6}}). Reply YES to book a site visit.',
      'Reply STOP to opt out',
      '{"body": ["Rahul", "Skyline Residency", "Noida Sector 62", "3BHK", "Rs. 1.25 Cr", "UPRERAPRJ12345"]}'::jsonb,
      ARRAY['real-estate', 'launch']
    ),
    (
      'price_drop_alert',
      'en_US',
      'Marketing',
      'Hi {{1}}, price update on {{2}} ({{3}}, {{4}}): now starting at {{5}}, previously {{6}}. Reply YES for the updated cost sheet!',
      'Reply STOP to opt out',
      '{"body": ["Rahul", "Skyline Residency", "3BHK", "Sector 62", "Rs. 92 Lakhs", "Rs. 98 Lakhs"]}'::jsonb,
      ARRAY['real-estate', 'offer']
    ),
    (
      're_engage_checkin',
      'en_US',
      'Marketing',
      'Hi {{1}}, checking in on your property search in {{2}}. We have new units available at {{3}}. Reply YES if you would like updated pricing.',
      'Reply STOP to opt out',
      '{"body": ["Rahul", "Noida Sector 62", "Skyline Residency"]}'::jsonb,
      ARRAY['real-estate', 're-engage']
    ),
    (
      'post_visit_thankyou',
      'en_US',
      'Utility',
      'Thank you for visiting {{2}}, {{1}}! Sharing our team contact for any floor plan or payment schedule questions on {{3}}.',
      NULL,
      '{"body": ["Rahul", "Skyline Residency", "Tower B 3BHK"]}'::jsonb,
      ARRAY['real-estate', 'site-visit']
    )
) AS v(name, language, category, body_text, footer_text, sample_values, tags)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.broadcast_templates bt
  WHERE bt.name = v.name AND bt.language = v.language
);

-- 3. Centralize all RE onboarding presets in seed_re_presets_for_account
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
  -- E. Custom Fields (only when account has none; retires obsolete fields for new signups)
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
  -- F. Quick Replies (per-title idempotent)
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

-- 4. Minimal, maintainable handle_new_user() trigger delegating domain presets
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_full_name    TEXT;
  v_account_id   UUID;
  v_trial_days   INTEGER;
  v_trial_tier   TEXT;
  v_trial_mode   TEXT;
  v_seat_limit   INTEGER;
  v_period_end   TIMESTAMPTZ;
BEGIN
  v_full_name := COALESCE(
    NULLIF(NEW.raw_user_meta_data->>'full_name', ''),
    NULLIF(NEW.raw_user_meta_data->>'name', ''),
    ''
  );

  SELECT
    COALESCE(default_trial_days, 14),
    COALESCE(NULLIF(default_trial_plan_tier, ''), 'starter'),
    COALESCE(NULLIF(trial_expiry_mode, ''), 'days')
  INTO v_trial_days, v_trial_tier, v_trial_mode
  FROM public.platform_settings
  WHERE id = 'default';

  v_trial_days := COALESCE(v_trial_days, 14);
  v_trial_tier := COALESCE(NULLIF(v_trial_tier, ''), 'starter');
  v_trial_mode := COALESCE(NULLIF(v_trial_mode, ''), 'days');

  SELECT seat_limit
  INTO v_seat_limit
  FROM public.plan_configs
  WHERE id = v_trial_tier;

  IF v_seat_limit IS NULL OR v_seat_limit < 1 THEN
    v_seat_limit := CASE v_trial_tier
      WHEN 'growth' THEN 10
      WHEN 'pro' THEN 25
      ELSE 3
    END;
  END IF;

  IF v_trial_mode = 'none' OR v_trial_days <= 0 THEN
    v_period_end := now() - INTERVAL '1 second';
  ELSE
    v_period_end := now() + make_interval(days => v_trial_days);
  END IF;

  INSERT INTO public.accounts (
    name,
    owner_user_id,
    subscription_status,
    plan_tier,
    seat_limit,
    current_period_end,
    default_currency,
    settings
  )
  VALUES (
    COALESCE(NULLIF(v_full_name, ''), NEW.email, 'My account'),
    NEW.id,
    'trialing',
    v_trial_tier,
    v_seat_limit,
    v_period_end,
    'INR',
    jsonb_build_object(
      'timezone', 'Asia/Kolkata',
      'auto_round_robin_on_ingest', TRUE
    )
  )
  RETURNING id INTO v_account_id;

  INSERT INTO public.profiles (user_id, full_name, email, account_id, account_role)
  VALUES (NEW.id, v_full_name, NEW.email, v_account_id, 'owner');

  PERFORM public.seed_re_presets_for_account(v_account_id, NEW.id);

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Failed to bootstrap account/profile for user %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.handle_new_user() OWNER TO postgres;

CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
