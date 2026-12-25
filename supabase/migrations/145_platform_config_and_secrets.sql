-- =============================================================================
-- 145_platform_config_and_secrets.sql
--
-- Extends `public.platform_settings` (`id = 'default'`, service-role only)
-- so platform operators can manage white-label branding, Meta App & Embedded
-- Signup/Social IDs, inbound email capture domain, VAPID push keys, Stripe
-- gateway settings, AI tunables, and encrypted platform secrets directly
-- from `/super-admin` with `.env` acting as fallback.
--
-- Idempotent — safe to run multiple times.
-- =============================================================================

ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS branding jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS meta_app_id text,
  ADD COLUMN IF NOT EXISTS meta_es_config_id text,
  ADD COLUMN IF NOT EXISTS meta_social_config_id text,
  ADD COLUMN IF NOT EXISTS inbound_email_domain text,
  ADD COLUMN IF NOT EXISTS vapid_public_key text,
  ADD COLUMN IF NOT EXISTS stripe_payment_method_types text,
  ADD COLUMN IF NOT EXISTS allowed_invite_hosts text,
  ADD COLUMN IF NOT EXISTS whatsapp_templates_dry_run boolean,
  ADD COLUMN IF NOT EXISTS ai_request_timeout_ms integer,
  ADD COLUMN IF NOT EXISTS ai_context_message_limit integer,
  ADD COLUMN IF NOT EXISTS secrets_enc text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.platform_settings'::regclass
      AND conname = 'platform_settings_ai_request_timeout_ms_check'
  ) THEN
    ALTER TABLE public.platform_settings
      ADD CONSTRAINT platform_settings_ai_request_timeout_ms_check
      CHECK (
        ai_request_timeout_ms IS NULL
        OR (ai_request_timeout_ms >= 1000 AND ai_request_timeout_ms <= 120000)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.platform_settings'::regclass
      AND conname = 'platform_settings_ai_context_message_limit_check'
  ) THEN
    ALTER TABLE public.platform_settings
      ADD CONSTRAINT platform_settings_ai_context_message_limit_check
      CHECK (
        ai_context_message_limit IS NULL
        OR (ai_context_message_limit >= 1 AND ai_context_message_limit <= 200)
      );
  END IF;
END
$$;

INSERT INTO public.platform_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

