-- ============================================================
-- 155_re_closed_loops.sql
--
-- Real Estate Workflow Suite (Phase 6 — Closed Loops):
--   1. deals.property_id FK to properties(id) so won/booked deals can
--      auto-decrement units_available and track unit inventory.
--   2. site_visits.status CHECK expanded to include 'cancelled'.
--   3. notifications: site_visit_id FK, action_url TEXT, and expanded
--      notifications_type_check including 'weekly_report'.
--   4. Harden public.redeem_invitation(p_token_hash) to lock the target
--      workspace row (FOR UPDATE) and enforce accounts.seat_limit under
--      concurrent redemptions, while preserving Migration 150 grants and
--      search_path pinning.
--
-- Idempotent — safe to re-run.
-- ============================================================

-- 1. deals.property_id
ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS property_id UUID REFERENCES public.properties(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_deals_account_property
  ON public.deals (account_id, property_id)
  WHERE property_id IS NOT NULL;

-- 2. site_visits.status CHECK constraint ('cancelled' support)
DO $$
DECLARE
  r RECORD;
BEGIN
  IF to_regclass('public.site_visits') IS NOT NULL THEN
    FOR r IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.site_visits'::regclass
        AND contype = 'c'
        AND (
          conname = 'site_visits_status_check'
          OR (
            pg_get_constraintdef(oid) LIKE '%pending%'
            AND pg_get_constraintdef(oid) LIKE '%confirmed%'
          )
        )
    LOOP
      EXECUTE format('ALTER TABLE public.site_visits DROP CONSTRAINT %I', r.conname);
    END LOOP;

    ALTER TABLE public.site_visits
      ADD CONSTRAINT site_visits_status_check
      CHECK (status IN ('pending', 'confirmed', 'completed', 'no_show', 'rescheduled', 'cancelled'));
  END IF;
END
$$;

-- 3. notifications.site_visit_id, action_url, and 'weekly_report' type
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS site_visit_id UUID REFERENCES public.site_visits(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS action_url TEXT;

CREATE INDEX IF NOT EXISTS idx_notifications_site_visit
  ON public.notifications (site_visit_id)
  WHERE site_visit_id IS NOT NULL;

DO $$
DECLARE
  r RECORD;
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
        'weekly_report'
      ));
  END IF;
END
$$;

-- 4. Seat-limit enforcement inside redeem_invitation()
CREATE OR REPLACE FUNCTION public.redeem_invitation(
  p_token_hash TEXT
) RETURNS UUID  -- the joined account_id
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_inv account_invitations%ROWTYPE;
  v_old_account_id UUID;
  v_old_account_owner UUID;
  v_has_data BOOLEAN;
  v_seat_limit INTEGER;
  v_member_count INTEGER;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM public.account_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = '22023';
  END IF;
  IF v_inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has already been redeemed'
      USING ERRCODE = '22023';
  END IF;
  IF v_inv.expires_at <= NOW() THEN
    RAISE EXCEPTION 'Invitation has expired' USING ERRCODE = '22023';
  END IF;

  -- Lock the target workspace row so concurrent invite redemptions cannot
  -- overshoot accounts.seat_limit.
  SELECT seat_limit
  INTO v_seat_limit
  FROM public.accounts
  WHERE id = v_inv.account_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workspace not found' USING ERRCODE = '22023';
  END IF;

  -- Caller's current account + its owner.
  SELECT p.account_id, a.owner_user_id
  INTO v_old_account_id, v_old_account_owner
  FROM public.profiles p
  JOIN public.accounts a ON a.id = p.account_id
  WHERE p.user_id = v_caller_id;

  IF v_old_account_id = v_inv.account_id THEN
    RAISE EXCEPTION 'You are already a member of this account'
      USING ERRCODE = '23505';
  END IF;

  SELECT COUNT(*)
  INTO v_member_count
  FROM public.profiles
  WHERE account_id = v_inv.account_id;

  IF v_seat_limit IS NOT NULL AND v_member_count >= v_seat_limit THEN
    RAISE EXCEPTION 'Workspace seat limit reached; ask the workspace owner to upgrade'
      USING ERRCODE = '22023';
  END IF;

  IF v_old_account_id IS NULL THEN
    INSERT INTO public.profiles (user_id, account_id, account_role, full_name, email)
    VALUES (
      v_caller_id,
      v_inv.account_id,
      v_inv.role,
      (SELECT COALESCE(raw_user_meta_data->>'full_name', '') FROM auth.users WHERE id = v_caller_id),
      (SELECT email FROM auth.users WHERE id = v_caller_id)
    );

    UPDATE public.account_invitations
    SET accepted_at = NOW(),
        accepted_by_user_id = v_caller_id
    WHERE id = v_inv.id;

    RETURN v_inv.account_id;
  END IF;

  IF v_old_account_owner <> v_caller_id THEN
    RAISE EXCEPTION 'You are already in a shared account; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.contacts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM public.conversations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM public.broadcasts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM public.message_templates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM public.tags WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM public.custom_fields WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM public.contact_notes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM public.whatsapp_config WHERE account_id = v_old_account_id
    LIMIT 1
  ) INTO v_has_data;

  IF v_has_data THEN
    RAISE EXCEPTION 'Your account already contains data; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  UPDATE public.profiles
  SET account_id = v_inv.account_id,
      account_role = v_inv.role
  WHERE user_id = v_caller_id;

  UPDATE public.account_invitations
  SET accepted_at = NOW(),
      accepted_by_user_id = v_caller_id
  WHERE id = v_inv.id;

  DELETE FROM public.accounts WHERE id = v_old_account_id;

  RETURN v_inv.account_id;
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_invitation(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_invitation(TEXT) TO authenticated, service_role;
