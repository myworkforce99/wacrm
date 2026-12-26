-- ============================================================
-- 143_disable_pg_cron_social_scheduler.sql
--
-- Deduplicates scheduled social post execution so `/api/cron/social-posts`
-- (invoked by the host VPS crontab / external cron scheduler) is the
-- single canonical scheduler. Removes the legacy `pg_cron` job added in
-- migration 133/134 that invoked the unconfigured Edge Function.
--
-- Idempotent and safe in environments without `pg_cron`.
-- ============================================================

DO $$
BEGIN
  IF to_regnamespace('cron') IS NOT NULL
     AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'social-post-scheduler')
  THEN
    PERFORM cron.unschedule('social-post-scheduler');
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Skipping pg_cron unschedule in environment: %', SQLERRM;
END $$;

