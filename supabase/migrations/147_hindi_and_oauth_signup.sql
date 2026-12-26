-- =============================================================================
-- 147_hindi_and_oauth_signup.sql
--
-- 1. Expands `profiles.preferred_locale` check constraint to permit `'hi'`
--    (Hindi / हिन्दी) alongside `'en'`, `'es'`, `'ko'`, `'pt'`.
-- 2. Updates `public.handle_new_user()` so OAuth signups (such as Google
--    Sign-In) populate `full_name` from `raw_user_meta_data->>'name'` when
--    `raw_user_meta_data->>'full_name'` is absent, while preserving all default
--    Indian currency ('INR'), IST timezone, pipeline, presets, and trial logic
--    from migration 142.
-- =============================================================================

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_preferred_locale_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_preferred_locale_check
    CHECK (
      preferred_locale IS NULL
      OR preferred_locale IN ('en', 'es', 'ko', 'pt', 'hi')
    );

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name    TEXT;
  v_account_id   UUID;
  v_pipeline_id  UUID;
  v_auto_24h     UUID;
  v_auto_2h      UUID;
  v_auto_noshow  UUID;
  v_flow_id      UUID;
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
    jsonb_build_object('timezone', 'Asia/Kolkata')
  )
  RETURNING id INTO v_account_id;

  INSERT INTO public.profiles (user_id, full_name, email, account_id, account_role)
  VALUES (NEW.id, v_full_name, NEW.email, v_account_id, 'owner');

  INSERT INTO public.pipelines (account_id, user_id, name)
  VALUES (v_account_id, NEW.id, 'Real Estate')
  RETURNING id INTO v_pipeline_id;

  INSERT INTO public.pipeline_stages (pipeline_id, name, position, color)
  VALUES
    (v_pipeline_id, 'New',                  0, '#3b82f6'),
    (v_pipeline_id, 'Contacted',            1, '#8b5cf6'),
    (v_pipeline_id, 'Site Visit',           2, '#ec4899'),
    (v_pipeline_id, 'Negotiation',          3, '#f59e0b'),
    (v_pipeline_id, 'Booking / Token Paid', 4, '#10b981');

  INSERT INTO public.automations (account_id, user_id, name, description, trigger_type, is_active)
  VALUES (v_account_id, NEW.id, 'T-24h Visit Confirmation', 'Sent 24 hours before a scheduled site visit.', 'visit_reminder_24h', TRUE)
  RETURNING id INTO v_auto_24h;

  INSERT INTO public.automation_steps (automation_id, step_type, step_config, position)
  VALUES (v_auto_24h, 'send_message', '{"body": "Hi, just confirming your site visit tomorrow at {{scheduled_at}} for {{property_title}}. Looking forward to seeing you!"}'::jsonb, 0);

  INSERT INTO public.automations (account_id, user_id, name, description, trigger_type, is_active)
  VALUES (v_account_id, NEW.id, 'T-2h Visit Reminder', 'Sent 2 hours before a confirmed site visit.', 'visit_reminder_2h', TRUE)
  RETURNING id INTO v_auto_2h;

  INSERT INTO public.automation_steps (automation_id, step_type, step_config, position)
  VALUES (v_auto_2h, 'send_message', '{"body": "Hi, a quick reminder about your site visit in 2 hours for {{property_title}}. {{#if pickup_required}}Our agent will pick you up from {{pickup_location}} at {{pickup_time}}. {{/if}}See you soon!"}'::jsonb, 0);

  INSERT INTO public.automations (account_id, user_id, name, description, trigger_type, is_active)
  VALUES (v_account_id, NEW.id, 'No-show Recovery', 'Sent when a pending visit passes its scheduled time.', 'visit_no_show', TRUE)
  RETURNING id INTO v_auto_noshow;

  INSERT INTO public.automation_steps (automation_id, step_type, step_config, position)
  VALUES (v_auto_noshow, 'send_message', '{"body": "Hi, it looks like we missed you for the site visit at {{property_title}}. Let us know if you would like to reschedule."}'::jsonb, 0);

  INSERT INTO public.flows (account_id, user_id, name, description, trigger_type, status, entry_node_id)
  VALUES (v_account_id, NEW.id, 'Real Estate Qualifier (Auto)', 'Automatically qualify new leads with budget, BHK, and location.', 'new_contact_created', 'draft', 'start')
  RETURNING id INTO v_flow_id;

  INSERT INTO public.flow_nodes (flow_id, node_key, node_type, config)
  VALUES
    (v_flow_id, 'start',            'start',                '{"next_node_key": "welcome"}'::jsonb),
    (v_flow_id, 'welcome',          'collect_input',        '{"prompt_text": "Namaste {{vars.name}} ji! Thanks for your interest. To help us find the perfect property, what is your estimated budget? (Reply with a number)", "var_key": "budget", "next_node_key": "capture_budget"}'::jsonb),
    (v_flow_id, 'capture_budget',   'update_contact_field', '{"field": "custom:lead_details.budget_max", "value": "{{vars.budget}}", "next_node_key": "ask_bhk"}'::jsonb),
    (v_flow_id, 'ask_bhk',          'send_buttons',         '{"text": "Which configuration are you looking for?", "buttons": [{"reply_id": "1bhk", "title": "1 BHK", "next_node_key": "capture_bhk"}, {"reply_id": "2bhk", "title": "2 BHK", "next_node_key": "capture_bhk"}, {"reply_id": "3bhk_plus", "title": "3+ BHK", "next_node_key": "capture_bhk"}]}'::jsonb),
    (v_flow_id, 'capture_bhk',      'update_contact_field', '{"field": "custom:lead_details.configuration_preference", "value": "{{vars.__last_interactive_reply_id}}", "next_node_key": "ask_location"}'::jsonb),
    (v_flow_id, 'ask_location',     'collect_input',        '{"prompt_text": "Got it. Which location are you looking for?", "var_key": "location", "next_node_key": "capture_location"}'::jsonb),
    (v_flow_id, 'capture_location', 'update_contact_field', '{"field": "custom:lead_details.location_preference", "value": "{{vars.location}}", "next_node_key": "routing"}'::jsonb),
    (v_flow_id, 'routing',          'assign_conversation',  '{"mode": "round_robin", "next_node_key": "end"}'::jsonb),
    (v_flow_id, 'end',              'end',                  '{}'::jsonb);

  PERFORM public.seed_re_presets_for_account(v_account_id, NEW.id);

  INSERT INTO public.lost_reasons (account_id, label, position)
  VALUES
    (v_account_id, 'Budget mismatch',              0),
    (v_account_id, 'Bought elsewhere',             1),
    (v_account_id, 'Not responding',               2),
    (v_account_id, 'Location / property mismatch', 3),
    (v_account_id, 'Loan rejected',                4),
    (v_account_id, 'Just browsing',                5),
    (v_account_id, 'Project delayed',              6),
    (v_account_id, 'Other',                        7)
  ON CONFLICT DO NOTHING;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Failed to bootstrap account/profile for user %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.handle_new_user() OWNER TO postgres;

