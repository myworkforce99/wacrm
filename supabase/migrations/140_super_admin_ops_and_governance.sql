-- ============================================================
-- 140_super_admin_ops_and_governance.sql
--
-- Sprint 3 Super Admin Operations, Governance & Compliance:
--   1. Create `super_admin_audit_logs` table (service-role only, RLS
--      enabled with zero tenant policies) to track all mutating
--      platform-operator actions across tenants and settings.
--   2. Extend `platform_settings` (`id = 'default'`) with global
--      service kill-switches (`ai_auto_reply_enabled`,
--      `broadcasts_enabled`, `social_publishing_enabled`) and a
--      tenant-visible incident/maintenance banner
--      (`maintenance_banner_message`, `maintenance_banner_tone`,
--      `maintenance_banner_active`).
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- 1. Super Admin Operator Audit Logs (service-role managed only)
CREATE TABLE IF NOT EXISTS public.super_admin_audit_logs (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_user_id  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  operator_email    text,
  action            text NOT NULL,
  target_account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  target_entity     text,
  target_id         text,
  metadata          jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address        text,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_super_admin_audit_logs_created
  ON public.super_admin_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_super_admin_audit_logs_target_account
  ON public.super_admin_audit_logs (target_account_id, created_at DESC);

ALTER TABLE public.super_admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- 2. Global Kill-Switches & Incident Banner on platform_settings
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS ai_auto_reply_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS broadcasts_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS social_publishing_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS maintenance_banner_message text,
  ADD COLUMN IF NOT EXISTS maintenance_banner_tone text,
  ADD COLUMN IF NOT EXISTS maintenance_banner_active boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.platform_settings'::regclass
      AND conname = 'platform_settings_maintenance_banner_tone_check'
  ) THEN
    ALTER TABLE public.platform_settings
      ADD CONSTRAINT platform_settings_maintenance_banner_tone_check
      CHECK (
        maintenance_banner_tone IS NULL
        OR maintenance_banner_tone IN ('info', 'warning', 'critical')
      );
  END IF;
END
$$;

