-- ============================================================
-- 136_ai_gemini_provider.sql
-- Expand the `provider` CHECK constraints on `ai_configs` and
-- `ai_usage_log` to allow `'gemini'` alongside `'openai'` and
-- `'anthropic'`.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

DO $$
DECLARE
  r record;
BEGIN
  IF to_regclass('public.ai_configs') IS NOT NULL THEN
    FOR r IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.ai_configs'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) LIKE '%provider%'
    LOOP
      EXECUTE format('ALTER TABLE public.ai_configs DROP CONSTRAINT %I', r.conname);
    END LOOP;

    ALTER TABLE public.ai_configs
      ADD CONSTRAINT ai_configs_provider_check
      CHECK (provider IN ('openai', 'anthropic', 'gemini'));
  END IF;

  IF to_regclass('public.ai_usage_log') IS NOT NULL THEN
    FOR r IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.ai_usage_log'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) LIKE '%provider%'
    LOOP
      EXECUTE format('ALTER TABLE public.ai_usage_log DROP CONSTRAINT %I', r.conname);
    END LOOP;

    ALTER TABLE public.ai_usage_log
      ADD CONSTRAINT ai_usage_log_provider_check
      CHECK (provider IN ('openai', 'anthropic', 'gemini'));
  END IF;
END
$$;

