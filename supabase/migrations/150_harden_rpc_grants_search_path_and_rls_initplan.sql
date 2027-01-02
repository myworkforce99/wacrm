-- Migration 150: Harden SECURITY DEFINER RPC grants, immutable function search_path,
-- and Auth RLS initplan caching.
--
-- 1. Revoke unnecessary PUBLIC / anon / authenticated EXECUTE privileges on
--    trigger functions, internal SQL helpers, and service_role-only RPCs
--    (`claim_ai_reply_slot`, `record_webhook_failure`, `_bcast_bump`,
--    `recompute_broadcast_counts`, `seed_re_presets_for_account`, etc.).
-- 2. Revoke PUBLIC / anon EXECUTE on authenticated-user RPCs
--    (`redeem_invitation`, `remove_account_member`, `set_member_role`,
--    `transfer_account_ownership`, `sync_profile_data`), preserving
--    `authenticated` and `service_role`.
--    (`peek_invitation` remains callable by anon for `/join/[token]`, and
--    `is_account_member` remains callable for RLS policy evaluation.)
-- 3. Pin `search_path = public, pg_temp` on the 10 remaining mutable functions.
-- 4. Wrap `auth.uid()` in `(select auth.uid())` on `notifications`, `profiles`,
--    and `push_subscriptions` policies to avoid per-row re-evaluation.

BEGIN;

-- 1a. Trigger functions: Postgres executes triggers as function owner;
--     no PostgREST / client role needs EXECUTE.
REVOKE ALL ON FUNCTION public.broadcast_recipient_aggregate_trigger() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_conversation_assignment() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_conversation_assigned() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_conversation_sla() FROM PUBLIC, anon, authenticated;

-- 1b. Internal / migration / service_role-only SECURITY DEFINER functions.
REVOKE ALL ON FUNCTION public._bcast_bump(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._bcast_bump(uuid, text, integer) TO service_role;

REVOKE ALL ON FUNCTION public.recompute_broadcast_counts(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recompute_broadcast_counts(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.seed_re_presets_for_account(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seed_re_presets_for_account(uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.merge_duplicate_contacts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_contacts() TO service_role;

REVOKE ALL ON FUNCTION public.merge_duplicate_conversations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_conversations() TO service_role;

REVOKE ALL ON FUNCTION public.claim_ai_reply_slot(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_ai_reply_slot(uuid, integer) TO service_role;

REVOKE ALL ON FUNCTION public.record_webhook_failure(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_webhook_failure(uuid, integer) TO service_role;

-- 2. Authenticated-user RPCs: disallow anon / PUBLIC, allow authenticated + service_role.
REVOKE ALL ON FUNCTION public.redeem_invitation(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_invitation(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.remove_account_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_account_member(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_member_role(uuid, public.account_role_enum) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_role(uuid, public.account_role_enum) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.transfer_account_ownership(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_account_ownership(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.sync_profile_data(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_profile_data(text) TO authenticated, service_role;

-- 3. Pin function search_path to prevent schema-shadowing / mutable search_path warnings.
ALTER FUNCTION public._bcast_cols_for_status(text) SET search_path = public, pg_temp;
ALTER FUNCTION public.log_conversation_assignment() SET search_path = public, pg_temp;
ALTER FUNCTION public.on_contact_created_lifecycle() SET search_path = public, pg_temp;
ALTER FUNCTION public.sync_budget_to_deal_value() SET search_path = public, pg_temp;
ALTER FUNCTION public.sync_conversation_assignee_from_deal() SET search_path = public, pg_temp;
ALTER FUNCTION public.sync_deal_assignee_from_conversation() SET search_path = public, pg_temp;
ALTER FUNCTION public.update_ai_configs_updated_at() SET search_path = public, pg_temp;
ALTER FUNCTION public.update_ai_knowledge_documents_updated_at() SET search_path = public, pg_temp;
ALTER FUNCTION public.update_conversation_sla() SET search_path = public, pg_temp;
ALTER FUNCTION public.update_updated_at_column() SET search_path = public, pg_temp;

-- 4. Cache auth.uid() via initplan `(select auth.uid())` in RLS policies.
DROP POLICY IF EXISTS notifications_select ON public.notifications;
CREATE POLICY notifications_select ON public.notifications
  FOR SELECT
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS notifications_update ON public.notifications;
CREATE POLICY notifications_update ON public.notifications
  FOR UPDATE
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS profiles_insert ON public.profiles;
CREATE POLICY profiles_insert ON public.profiles
  FOR INSERT
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT
  USING (((select auth.uid()) = user_id) OR is_account_member(account_id));

DROP POLICY IF EXISTS profiles_update ON public.profiles;
CREATE POLICY profiles_update ON public.profiles
  FOR UPDATE
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can manage own push_subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users can manage own push_subscriptions" ON public.push_subscriptions
  FOR ALL
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

COMMIT;
