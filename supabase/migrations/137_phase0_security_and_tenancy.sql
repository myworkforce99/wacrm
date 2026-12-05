-- ============================================================
-- 137_phase0_security_and_tenancy.sql
--
-- 1. Replace legacy per-user unique index on `message_templates`
--    (`user_id, name, language`) with account-scoped uniqueness
--    (`account_id, name, language`) so multiple admins in the same
--    account share one template catalog without colliding or
--    shadowing each other.
--
-- 2. Add indexed `accounts.inbound_email_prefix` (`left(id::text, 8)`)
--    kept in sync by a BEFORE INSERT trigger so inbound email webhook
--    resolution runs as an O(1) indexed lookup instead of scanning the
--    entire `accounts` table.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- 1. Account-scoped uniqueness on message_templates
DO $$
BEGIN
  IF to_regclass('public.message_templates') IS NOT NULL THEN
    -- Deduplicate any legacy per-user rows that collide on (account_id, name, language),
    -- preferring rows already linked to Meta and most recently updated.
    DELETE FROM public.message_templates mt
    USING (
      SELECT id
      FROM (
        SELECT
          id,
          ROW_NUMBER() OVER (
            PARTITION BY account_id, name, language
            ORDER BY
              (meta_template_id IS NOT NULL) DESC,
              updated_at DESC NULLS LAST,
              created_at DESC NULLS LAST,
              id DESC
          ) AS rn
        FROM public.message_templates
      ) ranked
      WHERE ranked.rn > 1
    ) dupes
    WHERE mt.id = dupes.id;

    DROP INDEX IF EXISTS public.message_templates_user_name_language_key;

    CREATE UNIQUE INDEX IF NOT EXISTS message_templates_account_name_language_key
      ON public.message_templates (account_id, name, language);
  END IF;
END
$$;

-- 2. Indexed O(1) prefix lookup for inbound email capture addresses
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS inbound_email_prefix TEXT;

UPDATE public.accounts
SET inbound_email_prefix = left(id::text, 8)
WHERE inbound_email_prefix IS NULL
   OR inbound_email_prefix <> left(id::text, 8);

ALTER TABLE public.accounts
  ALTER COLUMN inbound_email_prefix SET NOT NULL;

CREATE OR REPLACE FUNCTION public.set_account_inbound_email_prefix()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.inbound_email_prefix := left(NEW.id::text, 8);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_accounts_inbound_email_prefix ON public.accounts;
CREATE TRIGGER set_accounts_inbound_email_prefix
  BEFORE INSERT ON public.accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_account_inbound_email_prefix();

CREATE INDEX IF NOT EXISTS idx_accounts_inbound_email_prefix
  ON public.accounts (inbound_email_prefix);

