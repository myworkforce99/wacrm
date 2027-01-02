-- Post-migration assertions for the CI job in
-- `.github/workflows/migrations.yml`.
--
-- `supabase db reset` already fails on any statement Postgres rejects,
-- so this is not about syntax. It's about the quieter failure: a
-- migration that applies cleanly and does nothing. Every DDL statement
-- in this repo is guarded with IF NOT EXISTS / ON CONFLICT so the files
-- can be re-run safely, and that same guard turns a typo'd object name
-- into a silent no-op with a green checkmark.
--
-- Keep this thin. It is a smoke test for "did the migrations actually
-- build the schema", not a spec of it — asserting every column here
-- would just be the migrations restated in a second place, drifting.
DO $$
BEGIN
  -- The core tables, from 001.
  IF to_regclass('public.messages') IS NULL THEN
    RAISE EXCEPTION 'public.messages is missing — migrations did not apply';
  END IF;
  IF to_regclass('public.whatsapp_config') IS NULL THEN
    RAISE EXCEPTION 'public.whatsapp_config is missing — migrations did not apply';
  END IF;

  -- Supabase provides the storage schema; migrations 016/020/023 write
  -- to it. If it is absent the bucket migrations silently accomplish
  -- nothing, which is precisely the case a plain "no errors" run hides.
  IF to_regclass('storage.buckets') IS NULL THEN
    RAISE EXCEPTION
      'storage.buckets is missing — the storage schema was not available when the bucket migrations ran';
  END IF;

  -- Buckets are UPSERTed, so their absence means the INSERT never ran.
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'chat-media') THEN
    RAISE EXCEPTION 'the chat-media bucket row was not created (migration 023)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'flow-media') THEN
    RAISE EXCEPTION 'the flow-media bucket row was not created (migration 016)';
  END IF;

  -- Account scoping (017) is load-bearing for every RLS policy.
  IF to_regclass('public.accounts') IS NULL THEN
    RAISE EXCEPTION 'public.accounts is missing — migration 017 did not apply';
  END IF;

  -- The BSUID index (040) is the only thing stopping a username-only
  -- WhatsApp sender from forking a new contact per inbound message. A
  -- typo in its name would apply cleanly and guarantee nothing.
  IF to_regclass('public.idx_contacts_account_wa_user_id') IS NULL THEN
    RAISE EXCEPTION
      'idx_contacts_account_wa_user_id is missing — migration 040 did not apply';
  END IF;

  -- 041 repairs create_broadcast_with_recipients, which 037/038 shipped
  -- with an ambiguous bare `RETURNING id, contact_id` (SQLSTATE 42702 on
  -- first call — plpgsql resolves names at execution, not CREATE, so a
  -- plain replay can't catch it). Assert the qualified form is what's
  -- actually installed.
  IF pg_get_functiondef(
       'public.create_broadcast_with_recipients(uuid,uuid,text,text,text,integer,uuid[],jsonb[])'::regprocedure
     ) NOT LIKE '%RETURNING id, broadcast_recipients.contact_id%' THEN
    RAISE EXCEPTION
      'create_broadcast_with_recipients still has the ambiguous RETURNING — migration 041 did not apply';
  END IF;

  -- The failure-reason columns (042) are only ever written by the
  -- status webhook, which uses an untyped update — a missing column
  -- there is a runtime PostgREST error on every failed send, not a
  -- compile error.
  IF (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages'
      AND column_name IN ('error_code', 'error_title', 'error_details')
  ) <> 3 THEN
    RAISE EXCEPTION
      'messages.error_code/error_title/error_details are missing — migration 042 did not apply';
  END IF;

  -- Real estate schema extensions (043)
  IF to_regclass('public.lead_details') IS NULL THEN
    RAISE EXCEPTION 'public.lead_details is missing — migration 043 did not apply';
  END IF;
  IF to_regclass('public.properties') IS NULL THEN
    RAISE EXCEPTION 'public.properties is missing — migration 043 did not apply';
  END IF;
  IF to_regclass('public.site_visits') IS NULL THEN
    RAISE EXCEPTION 'public.site_visits is missing — migration 043 did not apply';
  END IF;

  -- Embedded signup columns (135)
  IF (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'whatsapp_config'
      AND column_name IN ('onboarding_method', 'business_id', 'embedded_signup_completed_at')
  ) <> 3 THEN
    RAISE EXCEPTION
      'whatsapp_config.onboarding_method/business_id/embedded_signup_completed_at are missing — migration 135 did not apply';
  END IF;

  -- Gemini provider CHECK constraints (136)
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ai_configs'::regclass
      AND conname = 'ai_configs_provider_check'
      AND pg_get_constraintdef(oid) LIKE '%gemini%'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ai_usage_log'::regclass
      AND conname = 'ai_usage_log_provider_check'
      AND pg_get_constraintdef(oid) LIKE '%gemini%'
  ) THEN
    RAISE EXCEPTION
      'ai_configs/ai_usage_log provider CHECK constraints missing gemini — migration 136 did not apply';
  END IF;

  -- Phase 0 security & tenancy schema invariants (137)
  IF to_regclass('public.message_templates_account_name_language_key') IS NULL THEN
    RAISE EXCEPTION
      'message_templates_account_name_language_key is missing — migration 137 did not apply';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'accounts'
      AND column_name = 'inbound_email_prefix'
  ) OR to_regclass('public.idx_accounts_inbound_email_prefix') IS NULL THEN
    RAISE EXCEPTION
      'accounts.inbound_email_prefix / idx_accounts_inbound_email_prefix missing — migration 137 did not apply';
  END IF;

  -- Phase 2 platform AI & super admin schema invariants (138)
  IF to_regclass('public.platform_admins') IS NULL THEN
    RAISE EXCEPTION 'public.platform_admins is missing — migration 138 did not apply';
  END IF;
  IF to_regclass('public.platform_settings') IS NULL THEN
    RAISE EXCEPTION 'public.platform_settings is missing — migration 138 did not apply';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'accounts'
      AND column_name = 'ai_monthly_token_limit'
  ) THEN
    RAISE EXCEPTION 'accounts.ai_monthly_token_limit is missing — migration 138 did not apply';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ai_configs'
      AND column_name = 'api_key' AND is_nullable = 'NO'
  ) THEN
    RAISE EXCEPTION 'ai_configs.api_key is still NOT NULL — migration 138 did not apply';
  END IF;

  -- Phase 5 audit logs, data deletion tracking & profile locale (139)
  IF to_regclass('public.audit_logs') IS NULL THEN
    RAISE EXCEPTION 'public.audit_logs is missing — migration 139 did not apply';
  END IF;
  IF to_regclass('public.data_deletion_requests') IS NULL THEN
    RAISE EXCEPTION 'public.data_deletion_requests is missing — migration 139 did not apply';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'preferred_locale'
  ) THEN
    RAISE EXCEPTION 'profiles.preferred_locale is missing — migration 139 did not apply';
  END IF;

  -- Super Admin ops & governance schema invariants (140)
  IF to_regclass('public.super_admin_audit_logs') IS NULL THEN
    RAISE EXCEPTION 'public.super_admin_audit_logs is missing — migration 140 did not apply';
  END IF;
  IF (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'platform_settings'
      AND column_name IN (
        'ai_auto_reply_enabled',
        'broadcasts_enabled',
        'social_publishing_enabled',
        'maintenance_banner_message',
        'maintenance_banner_tone',
        'maintenance_banner_active'
      )
  ) <> 6 THEN
    RAISE EXCEPTION
      'platform_settings kill-switch/banner columns are missing — migration 140 did not apply';
  END IF;

  -- Trial & Plan Catalog schema invariants (141)
  IF to_regclass('public.plan_configs') IS NULL THEN
    RAISE EXCEPTION 'public.plan_configs is missing — migration 141 did not apply';
  END IF;
  IF (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'platform_settings'
      AND column_name IN (
        'default_trial_days',
        'default_trial_plan_tier',
        'trial_expiry_mode'
      )
  ) <> 3 THEN
    RAISE EXCEPTION
      'platform_settings trial default columns are missing — migration 141 did not apply';
  END IF;

  -- India currency default invariants (142)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'accounts'
      AND column_name = 'default_currency' AND column_default ILIKE '%INR%'
  ) THEN
    RAISE EXCEPTION 'accounts.default_currency default is not INR — migration 142 did not apply';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'plan_configs'
      AND column_name = 'currency' AND column_default ILIKE '%INR%'
  ) THEN
    RAISE EXCEPTION 'plan_configs.currency default is not INR — migration 142 did not apply';
  END IF;

  -- Social OAuth pending selection store invariants (144)
  IF to_regclass('public.social_oauth_pending_selections') IS NULL THEN
    RAISE EXCEPTION
      'public.social_oauth_pending_selections is missing — migration 144 did not apply';
  END IF;

  -- Platform config & encrypted secrets invariants (145)
  IF (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'platform_settings'
      AND column_name IN (
        'branding',
        'meta_app_id',
        'meta_es_config_id',
        'meta_social_config_id',
        'inbound_email_domain',
        'vapid_public_key',
        'stripe_payment_method_types',
        'allowed_invite_hosts',
        'whatsapp_templates_dry_run',
        'ai_request_timeout_ms',
        'ai_context_message_limit',
        'secrets_enc'
      )
  ) <> 12 THEN
    RAISE EXCEPTION
      'platform_settings extended config/secrets columns are missing — migration 145 did not apply';
  END IF;

  -- Hardened RPC EXECUTE grants & search_path invariants (150)
  IF has_function_privilege(
       'anon',
       'public.claim_ai_reply_slot(uuid, integer)',
       'EXECUTE'
     ) OR has_function_privilege(
       'authenticated',
       'public.claim_ai_reply_slot(uuid, integer)',
       'EXECUTE'
     ) OR has_function_privilege(
       'anon',
       'public.record_webhook_failure(uuid, integer)',
       'EXECUTE'
     ) OR has_function_privilege(
       'authenticated',
       'public.record_webhook_failure(uuid, integer)',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION
      'claim_ai_reply_slot / record_webhook_failure must not be executable by anon or authenticated — migration 150 did not apply';
  END IF;

  -- Real Estate Workflow Suite invariants (151-153)
  IF (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'properties'
      AND column_name IN ('maps_url', 'listing_status', 'units_total', 'units_available', 'commission_pct')
  ) <> 5 THEN
    RAISE EXCEPTION 'properties workflow columns missing — migration 151 did not apply';
  END IF;
  IF (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'site_visits'
      AND column_name IN ('assigned_agent_id', 'outcome', 'outcome_feedback', 'outcome_logged_at', 'outcome_prompted_at')
  ) <> 5 THEN
    RAISE EXCEPTION 'site_visits outcome columns missing — migration 151 did not apply';
  END IF;
  IF (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'deals'
      AND column_name IN ('token_amount', 'commission_pct', 'commission_amount', 'commission_status', 'channel_partner_name', 're_engaged_at')
  ) <> 6 THEN
    RAISE EXCEPTION 'deals commission/re-engagement columns missing — migration 151 did not apply';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'conversations'
      AND column_name = 'last_customer_message_at'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages'
      AND column_name = 'voice_transcript'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'lead_details'
      AND column_name = 'ad_attribution'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'accounts'
      AND column_name = 'slug'
  ) THEN
    RAISE EXCEPTION 'conversations/messages/lead_details/accounts workflow columns missing — migration 151 did not apply';
  END IF;
  IF has_function_privilege('anon', 'public.bump_conversation_on_inbound(uuid, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.bump_conversation_on_inbound(uuid, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'bump_conversation_on_inbound must remain service_role-only — migration 151 did not preserve grants';
  END IF;
  IF to_regclass('public.property_share_links') IS NULL THEN
    RAISE EXCEPTION 'public.property_share_links is missing — migration 152 did not apply';
  END IF;
  IF to_regclass('public.channel_partners') IS NULL OR to_regclass('public.cp_registrations') IS NULL THEN
    RAISE EXCEPTION 'channel_partners / cp_registrations missing — migration 153 did not apply';
  END IF;

  -- Closed-loop hardening invariants (155)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'deals'
      AND column_name = 'property_id'
  ) OR (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'notifications'
      AND column_name IN ('site_visit_id', 'action_url')
  ) <> 2 THEN
    RAISE EXCEPTION 'deals.property_id or notifications closed-loop columns missing — migration 155 did not apply';
  END IF;
  IF has_function_privilege('anon', 'public.redeem_invitation(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'redeem_invitation must not be executable by anon — migration 155 did not preserve grants';
  END IF;

  -- Preset modernization invariants (156)
  IF (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'broadcast_templates'
      AND column_name IN ('sample_values', 'buttons', 'footer_text')
  ) <> 3 THEN
    RAISE EXCEPTION 'broadcast_templates Meta blueprint columns missing — migration 156 did not apply';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.broadcast_templates
    WHERE name !~ '^[a-z0-9_]+$' OR length(name) > 512
  ) THEN
    RAISE EXCEPTION 'broadcast_templates contains non-Meta-valid template names — migration 156 did not normalize them';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.notifications'::regclass
      AND conname = 'notifications_type_check'
      AND pg_get_constraintdef(oid) LIKE '%sla_breach%'
      AND pg_get_constraintdef(oid) LIKE '%stale_lead%'
  ) THEN
    RAISE EXCEPTION 'notifications_type_check missing sla_breach/stale_lead — migration 156 did not apply';
  END IF;
  IF pg_get_functiondef('public.handle_new_user()'::regprocedure)
       NOT LIKE '%seed_re_presets_for_account%' THEN
    RAISE EXCEPTION 'handle_new_user() does not delegate to seed_re_presets_for_account — migration 156 did not apply';
  END IF;
  IF has_function_privilege('anon', 'public.seed_re_presets_for_account(uuid, uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.seed_re_presets_for_account(uuid, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'seed_re_presets_for_account must remain service_role-only — migration 156 did not preserve grants';
  END IF;
  IF pg_get_functiondef('public.seed_re_presets_for_account(uuid, uuid)'::regprocedure)
       NOT LIKE '%Quick Requirements Poll%' THEN
    RAISE EXCEPTION 'seed_re_presets_for_account is missing interactive quick reply presets — migration 157 did not apply';
  END IF;

  RAISE NOTICE 'schema verification passed';
END
$$;

-- Two things this file has already been burned by, both verified in CI
-- rather than assumed:
--
-- 1. It must contain EXACTLY ONE statement. `supabase db query --file`
--    sends the whole file as a prepared statement, and a second
--    top-level statement fails with the distinctly unhelpful "cannot
--    insert multiple commands into a prepared statement" (commit
--    f91a6c8). Add assertions INSIDE the DO block above; do not append
--    a second one.
--
-- 2. A RAISE in here really does fail the job. A deliberately false
--    assertion (commit 42c7db0, run 31579334056) surfaced as
--    `failed to execute query: error: ...` and exited 1. This is not a
--    decorative green tick.
