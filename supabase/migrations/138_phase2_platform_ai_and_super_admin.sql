-- ============================================================
-- 138_phase2_platform_ai_and_super_admin.sql
--
-- Phase 2 Commercial SaaS Hardening:
--   1. Make `ai_configs.api_key`, `provider`, and `model` nullable so
--      workspaces can configure their AI assistant (`system_prompt`,
--      `is_active`, `auto_reply_enabled`, handoff rules) using
--      platform-managed `.env` credentials without storing a BYO key.
--   2. Expand `ai_usage_log.mode` CHECK constraint to track all AI
--      surfaces (`auto_reply`, `draft`, `inbound_email`,
--      `social_caption`, `playground`).
--   3. Add `accounts.ai_monthly_token_limit` (nullable bigint) for
--      per-tenant monthly AI quota overrides managed by Super Admins.
--   4. Create `platform_admins` (service-role/SQL managed only, self
--      SELECT only, never writable by tenant users).
--   5. Create `platform_settings` singleton table (service-role only)
--      for platform-wide AI provider/model overrides.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- 1. Nullable BYO fields on ai_configs for platform-managed AI
DO $$
BEGIN
  IF to_regclass('public.ai_configs') IS NOT NULL THEN
    ALTER TABLE public.ai_configs
      ALTER COLUMN api_key DROP NOT NULL,
      ALTER COLUMN provider DROP NOT NULL,
      ALTER COLUMN model DROP NOT NULL;
  END IF;
END
$$;

-- 2. Expand ai_usage_log.mode CHECK constraint
DO $$
DECLARE
  r record;
BEGIN
  IF to_regclass('public.ai_usage_log') IS NOT NULL THEN
    FOR r IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.ai_usage_log'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) LIKE '%mode%'
    LOOP
      EXECUTE format('ALTER TABLE public.ai_usage_log DROP CONSTRAINT %I', r.conname);
    END LOOP;

    ALTER TABLE public.ai_usage_log
      ADD CONSTRAINT ai_usage_log_mode_check
      CHECK (mode IN ('auto_reply', 'draft', 'inbound_email', 'social_caption', 'playground'));
  END IF;
END
$$;

-- 3. Per-tenant monthly AI token cap on accounts
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS ai_monthly_token_limit bigint
    CHECK (ai_monthly_token_limit IS NULL OR ai_monthly_token_limit >= 0);

-- 4. Platform-level Super Admin table (never writable by tenant users)
CREATE TABLE IF NOT EXISTS public.platform_admins (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email      text,
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_admins_self_select ON public.platform_admins;
CREATE POLICY platform_admins_self_select ON public.platform_admins
  FOR SELECT USING (user_id = auth.uid());

-- 5. Platform-wide settings singleton (service-role only)
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id          text PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  ai_provider text CHECK (ai_provider IS NULL OR ai_provider IN ('openai', 'anthropic', 'gemini')),
  ai_model    text,
  updated_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

INSERT INTO public.platform_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

