-- ============================================================
-- 152_property_share_links.sql
--
-- Trackable property showcase links (/p/[token]) for measuring buyer
-- brochure opens and reading duration, driving real-time agent alerts
-- without exposing contact PII on public routes.
--
-- Idempotent — safe to re-run.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.property_share_links (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id       UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  property_id      UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  contact_id       UUID REFERENCES public.contacts(id) ON DELETE SET NULL,
  created_by       UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  token            TEXT NOT NULL UNIQUE,
  view_count       INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0),
  total_seconds    INTEGER NOT NULL DEFAULT 0 CHECK (total_seconds >= 0),
  first_viewed_at  TIMESTAMPTZ,
  last_viewed_at   TIMESTAMPTZ,
  last_notified_at TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_property_share_links_account_prop
  ON public.property_share_links(account_id, property_id);
CREATE INDEX IF NOT EXISTS idx_property_share_links_contact
  ON public.property_share_links(account_id, contact_id)
  WHERE contact_id IS NOT NULL;

ALTER TABLE public.property_share_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS property_share_links_select ON public.property_share_links;
CREATE POLICY property_share_links_select ON public.property_share_links
  FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS property_share_links_insert ON public.property_share_links;
CREATE POLICY property_share_links_insert ON public.property_share_links
  FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

DROP POLICY IF EXISTS property_share_links_update ON public.property_share_links;
CREATE POLICY property_share_links_update ON public.property_share_links
  FOR UPDATE
  USING (is_account_member(account_id, 'agent'));

DROP POLICY IF EXISTS property_share_links_delete ON public.property_share_links;
CREATE POLICY property_share_links_delete ON public.property_share_links
  FOR DELETE
  USING (is_account_member(account_id, 'agent'));
