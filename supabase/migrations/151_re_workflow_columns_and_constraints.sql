-- ============================================================
-- 151_re_workflow_columns_and_constraints.sql
--
-- Real Estate Workflow Suite (Phase 1):
--   1. properties: maps_url, lightweight listing_status, unit counts,
--      and default brokerage commission_pct.
--   2. site_visits: assigned_agent_id + post-visit outcome & feedback fields.
--   3. deals: token_amount, brokerage commission tracking, CP attribution,
--      and re_engaged_at deduplication timestamp.
--   4. lead_details: ad_attribution JSONB for Meta Click-to-WhatsApp Ads.
--   5. messages: voice_transcript TEXT for searchable WhatsApp audio notes.
--   6. conversations: last_customer_message_at + backfill + updated
--      bump_conversation_on_inbound() for O(1) 24h window rescue filtering.
--   7. accounts: unique slug + cp_protection_days for /cp/[slug].
--   8. Expand ai_usage_log.mode & notifications.type CHECK constraints.
--
-- Idempotent — safe to re-run.
-- ============================================================

-- 1. properties
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS maps_url TEXT,
  ADD COLUMN IF NOT EXISTS listing_status TEXT NOT NULL DEFAULT 'available',
  ADD COLUMN IF NOT EXISTS units_total INTEGER,
  ADD COLUMN IF NOT EXISTS units_available INTEGER,
  ADD COLUMN IF NOT EXISTS commission_pct NUMERIC;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.properties'::regclass
      AND conname = 'properties_listing_status_check'
  ) THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT properties_listing_status_check
      CHECK (listing_status IN ('available', 'reserved', 'sold'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.properties'::regclass
      AND conname = 'properties_units_total_check'
  ) THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT properties_units_total_check
      CHECK (units_total IS NULL OR units_total >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.properties'::regclass
      AND conname = 'properties_units_available_check'
  ) THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT properties_units_available_check
      CHECK (units_available IS NULL OR units_available >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.properties'::regclass
      AND conname = 'properties_commission_pct_check'
  ) THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT properties_commission_pct_check
      CHECK (commission_pct IS NULL OR (commission_pct >= 0 AND commission_pct <= 100));
  END IF;
END
$$;

-- 2. site_visits
ALTER TABLE public.site_visits
  ADD COLUMN IF NOT EXISTS assigned_agent_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS outcome TEXT,
  ADD COLUMN IF NOT EXISTS outcome_feedback TEXT,
  ADD COLUMN IF NOT EXISTS outcome_logged_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS outcome_prompted_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.site_visits'::regclass
      AND conname = 'site_visits_outcome_check'
  ) THEN
    ALTER TABLE public.site_visits
      ADD CONSTRAINT site_visits_outcome_check
      CHECK (outcome IS NULL OR outcome IN ('hot', 'warm', 'cold', 'not_interested', 'no_show'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_site_visits_assigned_agent
  ON public.site_visits(account_id, assigned_agent_id)
  WHERE assigned_agent_id IS NOT NULL;

-- 3. deals
ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS token_amount NUMERIC,
  ADD COLUMN IF NOT EXISTS commission_pct NUMERIC,
  ADD COLUMN IF NOT EXISTS commission_amount NUMERIC,
  ADD COLUMN IF NOT EXISTS commission_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS channel_partner_name TEXT,
  ADD COLUMN IF NOT EXISTS re_engaged_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.deals'::regclass
      AND conname = 'deals_token_amount_check'
  ) THEN
    ALTER TABLE public.deals
      ADD CONSTRAINT deals_token_amount_check
      CHECK (token_amount IS NULL OR token_amount >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.deals'::regclass
      AND conname = 'deals_commission_pct_check'
  ) THEN
    ALTER TABLE public.deals
      ADD CONSTRAINT deals_commission_pct_check
      CHECK (commission_pct IS NULL OR (commission_pct >= 0 AND commission_pct <= 100));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.deals'::regclass
      AND conname = 'deals_commission_amount_check'
  ) THEN
    ALTER TABLE public.deals
      ADD CONSTRAINT deals_commission_amount_check
      CHECK (commission_amount IS NULL OR commission_amount >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.deals'::regclass
      AND conname = 'deals_commission_status_check'
  ) THEN
    ALTER TABLE public.deals
      ADD CONSTRAINT deals_commission_status_check
      CHECK (commission_status IN ('pending', 'invoiced', 'received'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_deals_re_engage_due
  ON public.deals(account_id, re_engage_on)
  WHERE status = 'lost' AND re_engage_on IS NOT NULL AND re_engaged_at IS NULL;

-- 4. lead_details
ALTER TABLE public.lead_details
  ADD COLUMN IF NOT EXISTS ad_attribution JSONB;

-- 5. messages
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS voice_transcript TEXT;

-- 6. conversations: O(1) 24h customer window tracking
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS last_customer_message_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_conversations_last_customer_msg
  ON public.conversations(account_id, last_customer_message_at)
  WHERE status = 'open';

UPDATE public.conversations c
SET last_customer_message_at = sub.last_in
FROM (
  SELECT conversation_id, MAX(created_at) AS last_in
  FROM public.messages
  WHERE sender_type = 'customer'
  GROUP BY conversation_id
) sub
WHERE c.id = sub.conversation_id
  AND c.last_customer_message_at IS NULL;

-- Preserve service_role-only EXECUTE lockstep from migration 150
CREATE OR REPLACE FUNCTION public.bump_conversation_on_inbound(
  p_conversation_id UUID,
  p_last_message_text TEXT
)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  UPDATE public.conversations
  SET unread_count             = COALESCE(unread_count, 0) + 1,
      last_message_text        = p_last_message_text,
      last_message_at          = NOW(),
      last_customer_message_at = NOW(),
      updated_at               = NOW()
  WHERE id = p_conversation_id;
$$;

REVOKE ALL ON FUNCTION public.bump_conversation_on_inbound(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bump_conversation_on_inbound(UUID, TEXT) TO service_role;

-- 7. accounts: public CP portal slug & protection window
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS cp_protection_days INTEGER NOT NULL DEFAULT 45;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.accounts'::regclass
      AND conname = 'accounts_cp_protection_days_check'
  ) THEN
    ALTER TABLE public.accounts
      ADD CONSTRAINT accounts_cp_protection_days_check
      CHECK (cp_protection_days >= 1 AND cp_protection_days <= 365);
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_slug_unique
  ON public.accounts(lower(slug))
  WHERE slug IS NOT NULL;

-- 8. Expand ai_usage_log.mode and notifications.type CHECK constraints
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
      CHECK (mode IN (
        'auto_reply',
        'draft',
        'inbound_email',
        'social_caption',
        'playground',
        'lead_extract',
        'voice_transcribe'
      ));
  END IF;

  IF to_regclass('public.notifications') IS NOT NULL THEN
    FOR r IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.notifications'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) LIKE '%type%'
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
        'cp_lead_registered'
      ));
  END IF;
END
$$;
