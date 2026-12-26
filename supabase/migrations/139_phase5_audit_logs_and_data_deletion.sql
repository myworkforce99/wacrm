-- ============================================================
-- 139_phase5_audit_logs_and_data_deletion.sql
--
-- Phase 5 Commercial SaaS Hardening:
--   1. Create `audit_logs` table for tenant-facing security &
--      compliance audit trails (WhatsApp disconnect, member role
--      changes, ownership transfer, API key lifecycle, bulk exports,
--      property deletions, workspace branding updates).
--      RLS: admin+ SELECT only (`is_account_member(account_id, 'admin')`).
--      Writes occur exclusively via server-side `supabaseAdmin()` so
--      tenant users cannot forge or tamper with audit history.
--   2. Create `data_deletion_requests` table to track Meta
--      `signed_request` automated deletion callbacks and surface
--      non-PII status verification by confirmation code.
--   3. Add `profiles.preferred_locale` (nullable text with CHECK
--      constraint `'en' | 'es' | 'ko' | 'pt'`) for per-user runtime
--      language preference persistence.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- 1. Tenant-facing Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id     uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  actor_user_id  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email    text,
  action         text NOT NULL,
  entity_type    text,
  entity_id      text,
  metadata       jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address     text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_account_created
  ON public.audit_logs (account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_account_action
  ON public.audit_logs (account_id, action, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS audit_logs_admin_select ON public.audit_logs;
CREATE POLICY audit_logs_admin_select ON public.audit_logs
  FOR SELECT USING (is_account_member(account_id, 'admin'));

-- 2. Meta Automated Data Deletion Request Tracking (service-role managed)
CREATE TABLE IF NOT EXISTS public.data_deletion_requests (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  confirmation_code text NOT NULL UNIQUE,
  platform          text NOT NULL DEFAULT 'meta',
  platform_user_id  text NOT NULL,
  status            text NOT NULL DEFAULT 'completed'
    CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  affected_accounts integer NOT NULL DEFAULT 0,
  requested_at      timestamptz NOT NULL DEFAULT now(),
  completed_at      timestamptz
);

CREATE INDEX IF NOT EXISTS idx_data_deletion_requests_code
  ON public.data_deletion_requests (confirmation_code);

ALTER TABLE public.data_deletion_requests ENABLE ROW LEVEL SECURITY;

-- 3. Per-user UI locale preference on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferred_locale text
    CHECK (preferred_locale IS NULL OR preferred_locale IN ('en', 'es', 'ko', 'pt'));

