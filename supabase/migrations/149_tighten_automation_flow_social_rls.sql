-- Migration 149: Tighten Automations, Flows, and Social Posts write RLS
--
-- Aligns PostgreSQL row-level security with app-level RBAC:
--   1. `automations`, `automation_steps`, `flows`, `flow_nodes` mutations
--      require `admin`+ (agents no longer access Growth bot/rule builders;
--      viewers retain read-only SELECT).
--   2. `social_posts` permits `agent` to insert/update/delete ONLY `draft`
--      and `failed` posts (and prevents transitioning into `scheduled` /
--      `publishing` / `published`), while `admin`+ can manage all statuses.

BEGIN;

-- Automations write policies -> admin+
DROP POLICY IF EXISTS automations_insert ON automations;
DROP POLICY IF EXISTS automations_update ON automations;
DROP POLICY IF EXISTS automations_delete ON automations;

CREATE POLICY automations_insert ON automations
  FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY automations_update ON automations
  FOR UPDATE USING (is_account_member(account_id, 'admin'));
CREATE POLICY automations_delete ON automations
  FOR DELETE USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS automation_steps_modify ON automation_steps;
CREATE POLICY automation_steps_modify ON automation_steps
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM automations a
      WHERE a.id = automation_steps.automation_id
        AND is_account_member(a.account_id, 'admin')
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM automations a
      WHERE a.id = automation_steps.automation_id
        AND is_account_member(a.account_id, 'admin')
    )
  );

-- Flows write policies -> admin+
DROP POLICY IF EXISTS flows_insert ON flows;
DROP POLICY IF EXISTS flows_update ON flows;
DROP POLICY IF EXISTS flows_delete ON flows;

CREATE POLICY flows_insert ON flows
  FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY flows_update ON flows
  FOR UPDATE USING (is_account_member(account_id, 'admin'));
CREATE POLICY flows_delete ON flows
  FOR DELETE USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS flow_nodes_modify ON flow_nodes;
CREATE POLICY flow_nodes_modify ON flow_nodes
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM flows f
      WHERE f.id = flow_nodes.flow_id
        AND is_account_member(f.account_id, 'admin')
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM flows f
      WHERE f.id = flow_nodes.flow_id
        AND is_account_member(f.account_id, 'admin')
    )
  );

-- Social Posts: agents limited to draft / failed posts; admin+ manage all statuses
DROP POLICY IF EXISTS social_posts_insert ON social_posts;
DROP POLICY IF EXISTS social_posts_update ON social_posts;
DROP POLICY IF EXISTS social_posts_delete ON social_posts;

CREATE POLICY social_posts_insert ON social_posts
  FOR INSERT WITH CHECK (
    is_account_member(account_id, 'admin')
    OR (
      is_account_member(account_id, 'agent')
      AND status IN ('draft', 'failed')
    )
  );

CREATE POLICY social_posts_update ON social_posts
  FOR UPDATE USING (
    is_account_member(account_id, 'admin')
    OR (
      is_account_member(account_id, 'agent')
      AND status IN ('draft', 'failed')
    )
  ) WITH CHECK (
    is_account_member(account_id, 'admin')
    OR (
      is_account_member(account_id, 'agent')
      AND status IN ('draft', 'failed')
    )
  );

CREATE POLICY social_posts_delete ON social_posts
  FOR DELETE USING (
    is_account_member(account_id, 'admin')
    OR (
      is_account_member(account_id, 'agent')
      AND status IN ('draft', 'failed')
    )
  );

COMMIT;
