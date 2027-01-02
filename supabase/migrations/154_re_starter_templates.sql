-- ============================================================
-- 154_re_starter_templates.sql
--
-- Seed additional real-estate broadcast templates in `broadcast_templates`
-- (re-engagement check-in and post-visit follow-up) idempotently.
--
-- Idempotent — safe to re-run.
-- ============================================================

INSERT INTO public.broadcast_templates (name, language, category, body_text, tags)
SELECT
  v.name,
  v.language,
  v.category,
  v.body_text,
  v.tags
FROM (
  VALUES
    (
      'Re-Engagement Check-In',
      'en_US',
      'Utility',
      'Hi {{1}} ji, checking in on your property search in {{2}}. We have fresh inventory and updated pricing on {{3}} — would you like the latest cost sheet?',
      ARRAY['real-estate', 're-engage']
    ),
    (
      'Post-Visit Thank You',
      'en_US',
      'Utility',
      'Thank you for visiting {{2}}, {{1}} ji! Sharing the payment plan and unit options for your review. Reply with any questions or to lock a priority unit.',
      ARRAY['real-estate', 'site-visit']
    )
) AS v(name, language, category, body_text, tags)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.broadcast_templates bt
  WHERE bt.name = v.name AND bt.language = v.language
);
