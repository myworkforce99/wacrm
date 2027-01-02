-- ============================================================
-- 153_channel_partners_and_registrations.sql
--
-- Lightweight Channel Partner (sub-broker) registry and timestamped
-- lead protection records for /cp/[slug] deduplicated intake.
--
-- Idempotent — safe to re-run.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.channel_partners (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id       UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  phone            TEXT NOT NULL,
  phone_normalized TEXT GENERATED ALWAYS AS (regexp_replace(phone, '\D', '', 'g')) STORED,
  company_name     TEXT,
  rera_id          TEXT,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_channel_partners_account_phone
  ON public.channel_partners(account_id, phone_normalized)
  WHERE phone_normalized <> '';

CREATE INDEX IF NOT EXISTS idx_channel_partners_account
  ON public.channel_partners(account_id);

ALTER TABLE public.channel_partners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS channel_partners_select ON public.channel_partners;
CREATE POLICY channel_partners_select ON public.channel_partners
  FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS channel_partners_insert ON public.channel_partners;
CREATE POLICY channel_partners_insert ON public.channel_partners
  FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS channel_partners_update ON public.channel_partners;
CREATE POLICY channel_partners_update ON public.channel_partners
  FOR UPDATE
  USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS channel_partners_delete ON public.channel_partners;
CREATE POLICY channel_partners_delete ON public.channel_partners
  FOR DELETE
  USING (is_account_member(account_id, 'admin'));

DROP TRIGGER IF EXISTS set_updated_at ON public.channel_partners;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.channel_partners
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================
-- CP REGISTRATIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.cp_registrations (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id            UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  channel_partner_id    UUID NOT NULL REFERENCES public.channel_partners(id) ON DELETE CASCADE,
  contact_id            UUID NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  property_id           UUID REFERENCES public.properties(id) ON DELETE SET NULL,
  status                TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'expired', 'converted')),
  protection_expires_at TIMESTAMPTZ NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cp_registrations_account_contact
  ON public.cp_registrations(account_id, contact_id, protection_expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_cp_registrations_partner
  ON public.cp_registrations(account_id, channel_partner_id);

ALTER TABLE public.cp_registrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cp_registrations_select ON public.cp_registrations;
CREATE POLICY cp_registrations_select ON public.cp_registrations
  FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS cp_registrations_insert ON public.cp_registrations;
CREATE POLICY cp_registrations_insert ON public.cp_registrations
  FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS cp_registrations_update ON public.cp_registrations;
CREATE POLICY cp_registrations_update ON public.cp_registrations
  FOR UPDATE
  USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS cp_registrations_delete ON public.cp_registrations;
CREATE POLICY cp_registrations_delete ON public.cp_registrations
  FOR DELETE
  USING (is_account_member(account_id, 'admin'));
