-- ============================================================
-- 134_performance_indexes.sql
-- Production Optimization & Cost Reduction:
-- 1. Drops member_presence from supabase_realtime publication to
--    eliminate 200M+ monthly WebSocket CDC broadcast storm.
-- 2. Adds missing performance indexes on high-frequency tables:
--    - deals(contact_id), deals(assigned_to)
--    - site_visits(scheduled_at), site_visits(account_id, status, scheduled_at)
--    - site_visits(property_id)
--    - messages(conversation_id, created_at)
-- 3. Adjusts social-post-scheduler pg_cron frequency from 1m to 5m.
-- ============================================================

-- 1. Drop member_presence from realtime publication to stop CDC explosion
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'member_presence'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE member_presence;
  END IF;
END $$;

-- 2. Performance indexes
-- Speeds up contacts -> deals joins and contact listing
CREATE INDEX IF NOT EXISTS idx_deals_contact_id
  ON deals (contact_id);

-- Speeds up agent-scoped deals filtering
CREATE INDEX IF NOT EXISTS idx_deals_assigned_to
  ON deals (assigned_to);

-- Speeds up site-visit date filtering on dashboard and cron
CREATE INDEX IF NOT EXISTS idx_site_visits_scheduled_at
  ON site_visits (scheduled_at);

-- Speeds up cron reminder queries (pending visits in time window)
CREATE INDEX IF NOT EXISTS idx_site_visits_status_scheduled
  ON site_visits (account_id, status, scheduled_at);

-- Speeds up property lookup by site visit
CREATE INDEX IF NOT EXISTS idx_site_visits_property_id
  ON site_visits (property_id);

-- Speeds up conversation messages loading in chronological order
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON messages (conversation_id, created_at ASC);

-- 3. Adjust social-post-scheduler pg_cron from 1m to 5m to save 34k+ function invocations/mo
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'social-post-scheduler') THEN
    PERFORM cron.unschedule('social-post-scheduler');
  END IF;

  PERFORM cron.schedule(
    'social-post-scheduler',
    '*/5 * * * *',
    $cron$
      SELECT net.http_post(
        url := COALESCE(current_setting('app.supabase_functions_url', true), 'http://localhost:54321/functions/v1') || '/social-post-scheduler',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || COALESCE(current_setting('app.service_role_key', true), '')
        ),
        body := '{}'::jsonb
      );
    $cron$
  );
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Skipping pg_cron adjustment: %', SQLERRM;
END $$;
