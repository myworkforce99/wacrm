# Super Admin Operations & Bug-Triage Implementation Plan

> **Purpose:** Evolve the baseline `/super-admin` console (`src/components/super-admin/super-admin-client.tsx`) into a feature-rich, modular **Operations, Analytics, Customer Support & Bug-Triage Command Center** with zero regressions to tenant CRM workflows.
>
> **Target Executor:** Coding agent in a fresh conversation window. Execute **one Sprint (or sub-section) per session / PR** — never bundle unrelated sprints together.

---

## 0. Mandatory Pre-Flight & Zero-Regression Guardrails (Read Every Session)

Before editing a single line of code, the agent **MUST** read and obey:

1. [`AGENT_MASTER_CONTEXT.md`](./AGENT_MASTER_CONTEXT.md) — 3 ID spaces (`accounts.id`, `profiles.id`, `auth.users.id`), RBAC predicates, Meta 24h window, i18n parity, and UI/UX standards.
2. [`docs/agent/ARCHITECTURE.md`](./docs/agent/ARCHITECTURE.md) — stack versions (Next.js 16.3.5, React 19.2.4, Tailwind v4, `@base-ui/react` UI kit — **never import `@radix-ui/*`**), chart wrappers (`recharts` + `src/components/tremor/*`), and conventions.
3. [`docs/agent/SCHEMA_REFERENCE.md`](./docs/agent/SCHEMA_REFERENCE.md) — live table inventory (currently **`139_phase5_audit_logs_and_data_deletion.sql`**; new migrations start at **`140_*.sql`**).
4. [`docs/agent/AGENT_GUARDRAILS.md`](./docs/agent/AGENT_GUARDRAILS.md) — protected files (`supabase/migrations/001..139`, existing RLS policies, `src/middleware.ts` `withRefreshedCookies`, `src/lib/rate-limit.ts`, `src/lib/auth/roles.ts`, `AGENTS.md`).

### Non-Negotiable Execution Rules

- **Super Admin Isolation:** Every `/api/super-admin/*` route MUST call `requireSuperAdmin()` from `src/lib/auth/super-admin.ts` as its first statement and handle errors with `toErrorResponse(err)` from `src/lib/auth/account.ts`. Never loosen tenant RLS (`is_account_member(...)`).
- **No Secret Leakage:** Never return decrypted Meta `access_token`, `verify_token`, `pin_enc`, `webhook_endpoints.secret`, `api_keys.key_hash`, or raw `.env` secrets in any `/api/super-admin/*` response or diagnostic export. Only expose boolean flags (`has_access_token`) or masked prefixes (`key_prefix`).
- **Modularize Without Breaking Existing Routes:** Existing endpoints (`/api/super-admin/tenants`, `/api/super-admin/tenants/[accountId]`, `/api/super-admin/whatsapp/[accountId]`, `/api/super-admin/ai-usage`, `/api/super-admin/ai-settings`, `/api/super-admin/health`) must keep their existing request/response contracts backward-compatible while adding new fields or endpoints.
- **Database Immutability:** Never edit `supabase/migrations/001_*.sql` through `139_*.sql`. Any schema addition goes into `140_*.sql`+ and updates both `docs/agent/SCHEMA_REFERENCE.md` and `supabase/ci/verify-schema.sql` (remember `verify-schema.sql` must remain **one** `DO $$ ... $$;` statement).
- **4-Locale i18n Parity:** Zero hardcoded English in JSX. Every new string under `SuperAdmin` (or new namespaces) must be added identically across `messages/en.json`, `messages/es.json`, `messages/ko.json`, and `messages/pt.json`.
- **Co-located Tests:** Every new or updated `/api/super-admin/*` route and `src/lib/super-admin/*` module requires a co-located `.test.ts` file (see `src/app/api/super-admin/tenants/[accountId]/route.test.ts` as template).
- **Definition of Done (run after EVERY Sprint before concluding):**
  ```bash
  npm run typecheck
  npm run lint
  npm run format:check
  npx vitest run src/i18n/messages.test.ts
  npm run test
  ```

---

## Current Baseline vs. Target Architecture

### What Already Exists

- `src/app/super-admin/page.tsx` — server-gated entry (`requireSuperAdmin()`), renders `<SuperAdminClient />`.
- `src/components/super-admin/super-admin-client.tsx` (1,404 lines) — 4 flat tabs:
  1. `tenants`: search (`name`, `id`, `owner_email`), `status`/`tier` filters, edit modal (`subscription_status`, `plan_tier`, `seat_limit`, `current_period_end`, `ai_monthly_token_limit`).
  2. `whatsapp`: workspace selector, live probe (`?probe=1`), manual config form (`phone_number_id`, `waba_id`, `access_token`, `verify_token`, `pin`, `mirror_inbound_media`), reset config.
  3. `ai`: 30-day totals (`ai_usage_log`), `.env` key badges, `platform_settings` provider/model override, per-tenant token table. (Note: `/api/super-admin/ai-usage` already computes `by_model` and `by_mode`, which the UI does not yet render.)
  4. `health`: `.env` config cards, failed `social_posts`, failed `automation_logs`.
- **Resolved Baseline Bugs:** `src/app/api/super-admin/health/route.ts` joins `social_account:social_accounts(platform, display_name)` (since `platform` lives on `social_accounts`) and selects `automation_logs.error_message` (instead of `error`).

### Target Modular Component Structure (`src/components/super-admin/`)

Split the monolithic `super-admin-client.tsx` cleanly into focused modules as each sprint executes:

```text
src/components/super-admin/
├── super-admin-client.tsx          # Shell: sidebar nav, header, ⌘K quick-jump, tab/view router
├── ops-command-palette.tsx         # ⌘K global lookup (account, email, phone_number_id, waba_id, stripe_customer_id)
├── overview-analytics-tab.tsx      # KPI strip, MRR/plan-mix charts, expiring trials radar, AI & message trends
├── tenants-tab.tsx                 # Paginated tenant directory + quick-actions
├── tenant-detail-drawer.tsx        # Workspace 360° slide-over (members, billing, WA, audit logs, +7d trial, Stripe sync, diagnostic export)
├── whatsapp-ops-tab.tsx            # Existing WA provisioning/probe + Template Force-Sync + Social Token Watchdog
├── triage-queues-tab.tsx           # Failed WA messages, stuck social_posts/broadcasts/flow_runs, dead webhooks, manual cron runner
├── ai-ops-tab.tsx                  # Daily burn chart, by_model/by_mode charts, >80% cap alerts, platform override
├── support-rescue-tab.tsx          # Unlinked user / invite rescue, portal/inbound-email debugger, test lead injector
└── governance-tab.tsx              # Super admin audit logs, platform_admins roster, global kill-switches, Meta deletion queue
```

---

## Sprint 1 (P1) — Ops Shell, Visual Analytics & Workspace 360° Drill-Down

_Goal: Upgrade navigation and visibility using existing DB tables (zero migrations required), surface unused telemetry (`by_model`, `by_mode`, expiring trials, MRR), and give operators a 1-click Workspace 360° drawer for billing/support rescues._

### 1.1 Modularize Shell & Add Operator `⌘K` Quick-Jump

- **Backend (`GET /api/super-admin/tenants`):**
  - Extend [tenants/route.ts](file:///home/ayush/Documents/Projects/wacrm/src/app/api/super-admin/tenants/route.ts) to support `limit` / `offset` pagination (default `limit=50`, max `200`, returning `total_count`), `stripe_customer_id` / `stripe_subscription_id` in select, and search matching on `phone_number_id`, `waba_id`, and `stripe_customer_id` in addition to `name`, `id`, `owner_email`, and `owner_name`.
- **Frontend:**
  - Refactor `super-admin-client.tsx` into a left-rail / responsive top-nav Ops Shell with a persistent `⌘K` search button ([ops-command-palette.tsx](file:///home/ayush/Documents/Projects/wacrm/src/components/super-admin/ops-command-palette.tsx)) so operators can jump straight to a workspace from a Meta `phone_number_id`, `waba_id`, Stripe ID, or owner email.

### 1.2 Visual Analytics Overview Tab (`GET /api/super-admin/analytics`)

- **Backend (`src/app/api/super-admin/analytics/route.ts` + `.test.ts`):**
  - Query `accounts` (`plan_tier`, `subscription_status`, `current_period_end`, `created_at`), `ai_usage_log` (last 30 days grouped by UTC day + provider + mode), and `messages` (last 14–30 days grouped by day + `status`: `sent`, `delivered`, `read`, `failed`).
  - Compute:
    - **KPI summary:** total workspaces, active paying, trialing, `past_due`/`paused`, trials expiring in `<= 72h`, and estimated MRR derived from `PLANS` (`src/lib/billing/plans.ts` + env/catalog display prices).
    - **Plan & Status breakdown:** counts per `plan_tier` and `subscription_status`.
    - **Expiring Trials & At-Risk Radar:** list of workspaces where `subscription_status = 'trialing'` and `current_period_end` is within 72h (or already expired), plus `past_due` workspaces.
- **Frontend (`overview-analytics-tab.tsx` + enhanced `ai-ops-tab.tsx`):**
  - Render KPI cards + interactive `recharts` / `src/components/tremor/bar-chart.tsx` charts:
    1. Daily AI token burn (stacked by `provider` or `mode`) + `by_model` / `by_mode` breakdown cards (using data already returned by `/api/super-admin/ai-usage`).
    2. Daily WhatsApp message throughput vs. failures (`sent`/`delivered`/`read`/`failed`).
    3. Plan-tier & subscription-status distribution bar/donut.
    4. Expiring Trials & At-Risk Workspaces watchlist with **1-click `+7d Trial`** and **Open 360° Drawer** buttons.

### 1.3 Workspace 360° Drill-Down Drawer & Stripe/Diagnostic Tools

- **Backend (`GET /api/super-admin/tenants/[accountId]` + `POST /api/super-admin/tenants/[accountId]/sync-stripe`):**
  - `GET /api/super-admin/tenants/[accountId]`: return full non-secret workspace snapshot:
    - Account details (`id`, `name`, `plan_tier`, `subscription_status`, `seat_limit`, `current_period_end`, `default_currency`, `stripe_customer_id`, `stripe_subscription_id`, `ai_monthly_token_limit`, `inbound_email_prefix`, `portal_connections`, `settings`).
    - Members roster from `profiles` (`user_id`, `full_name`, `email`, `account_role`, `is_available`, `preferred_locale`) + pending `account_invitations` (no token hash).
    - Operational counts (`contacts`, `conversations`, `properties`, `site_visits`, `deals`, active `api_keys` prefixes, connected `social_accounts` without `access_token_enc`).
    - WhatsApp config safe metadata + last 20 tenant `audit_logs` rows.
    - When `?export=1` is passed, also bundle recent failed `messages`, `automation_logs`, and `flow_runs` (strictly scrubbed of secrets) with `Content-Disposition: attachment; filename="diagnostic-${accountId}.json"` for bug reproduction.
  - `POST /api/super-admin/tenants/[accountId]/sync-stripe`:
    - When `stripe_subscription_id` exists and Stripe is configured (`getStripeClient()`), fetch the live subscription from Stripe (`stripe.subscriptions.retrieve(..., { expand: ['items.data'] })`), map `status` + `plan_tier` (`resolvePlanTierFromPriceId`) + `seat_limit` (`getPlanDefinition`) + `current_period_end`, update `accounts`, and return the refreshed tenant row.
- **Frontend (`tenant-detail-drawer.tsx`):**
  - Slide-over `@base-ui/react` `Sheet` showing Overview, Members, Integrations (WA + Social + Portals), Recent Audit Logs, and Quick Ops actions (**Extend Trial +7d**, **Re-sync Stripe**, **Open WA Ops**, **Download Diagnostic JSON**).

**Sprint 1 Definition of Done:** All analytics and 360° endpoints have unit tests, zero secrets leak in diagnostic exports, `by_model`/`by_mode` charts render cleanly, and `typecheck`, `lint`, `format:check`, `messages.test.ts`, and `test` pass.

---

## Sprint 2 (P1) — Production Bug Triage, Meta Failure Inspector & Queue Recovery

_Goal: Give operators direct visibility and 1-click recovery actions for failed Meta messages, stuck social/broadcast/flow queues, dead webhooks, and manual cron runs — without needing SSH or raw SQL access._

### 2.1 Expand Health API Coverage

- **Action:** Extend `src/app/api/super-admin/health/route.ts` and `src/app/api/super-admin/health/route.test.ts` with additional queue summaries (`flow_runs`, `webhook_endpoints` auto-disabled count, `broadcasts` stuck in `sending`).

### 2.2 WhatsApp & Meta Failure Inspector + Self-Healing Actions

- **Backend:**
  - `GET /api/super-admin/messaging/failures?accountId=&code=&days=7`:
    - Query `messages` (`status = 'failed'`, `error_code`, `error_title`, `error_details`, `content_type`, `template_name`, `created_at`) joined with `conversations!inner(account_id, contact_id)` so operators see platform-wide failure counts grouped by `error_code` (e.g., `131042` billing, `131047` 24h window, `132015` paused template, `190` auth) and per-tenant recent failed messages.
  - `POST /api/super-admin/whatsapp/[accountId]/sync-templates`:
    - Decrypt `whatsapp_config.access_token`, call `provisionTemplatesAfterConnect()` (or `syncTemplatesFromMeta`) on behalf of that tenant, and optionally re-seed starter templates if `{ seedStarters: true }` is passed.
  - `GET /api/super-admin/social/accounts?expiringWithinDays=7`:
    - List `social_accounts` where `is_active = false` or `token_expires_at <= now() + N days` (excluding `access_token_enc`) so operators can warn tenants before scheduled Instagram/Facebook posts fail.

### 2.3 Stuck Jobs, Queues & Webhook Recovery (`triage-queues-tab.tsx`)

- **Backend (`src/app/api/super-admin/queues/route.ts` + `[kind]/[id]/route.ts` + tests):**
  - `GET /api/super-admin/queues`: surface actionable queues across tenants:
    1. **Social Posts (`social_posts`):** `status IN ('failed', 'publishing')` (include `account_id`, `social_account_id`, `social_account:social_accounts(platform, display_name)`, `failure_reason`, `retry_count`, `scheduled_at`, `last_attempt_at`).
    2. **Stuck Broadcasts (`broadcasts`):** `status = 'sending'` older than 15 minutes or `status = 'failed'`, with `total_recipients`, `sent_count`, `failed_count`.
    3. **Active / Stalled Flow Runs (`flow_runs`):** `status = 'active'` with `last_advanced_at` older than 2 hours, or `status = 'failed'`, including `current_node_key`, `reprompt_count`, `end_reason`, and ability to inspect `flow_run_events` (`GET /api/super-admin/queues/flow-runs/[id]`).
    4. **Overdue Pending Automations (`automation_pending_executions`):** `status IN ('pending', 'failed')` where `run_at < now()`.
    5. **Disabled Outbound Webhooks (`webhook_endpoints`):** `is_active = false` or `failure_count >= 5` (auto-disabled at 15 consecutive failures by `src/lib/webhooks/deliver.ts`).
  - `POST /api/super-admin/queues/[kind]/[id]`: safe recovery actions validated via Zod:
    - `social_post`: `requeue` (sets `status = 'scheduled'`, `scheduled_at = now()`, clears `failure_reason`) or `reset_draft` (`status = 'draft'`).
    - `broadcast`: `mark_failed` or `resume` (re-triggers `/api/whatsapp/broadcast` or resets `sending` lock cleanly).
    - `flow_run`: `force_end` (sets `status = 'timed_out'`, `ended_at = now()`, `end_reason = 'super_admin_terminated'`, unblocking `idx_one_active_run_per_contact` so new messages can start fresh flows!).
    - `webhook_endpoint`: `reenable` (sets `is_active = true`, `failure_count = 0`).

### 2.4 Server-Side Manual Cron Runner

- **Backend (`POST /api/super-admin/crons/run` + `.test.ts`):**
  - Accepts `{ job: 'site-visits' | 'social-posts' | 'stale-leads' | 'weekly-report' }`.
  - Requires `requireSuperAdmin()`, reads `process.env.CRON_SECRET` server-side (never exposed to browser), invokes the corresponding `/api/cron/<job>` handler internally (passing `Authorization: Bearer ${CRON_SECRET}`), and returns HTTP status + parsed JSON summary.
- **Frontend:** Add a "Cron Jobs" panel inside `triage-queues-tab.tsx` with 1-click run buttons and live response output cards.

**Sprint 2 Definition of Done:** `automation_logs.error_message` bug fixed, operators can inspect Meta `error_code`s, terminate stuck `flow_runs`, requeue failed `social_posts`, re-enable disabled `webhook_endpoints`, and run cron jobs safely with unit test coverage.

---

## Sprint 3 (P2) — Customer Support Rescue, Platform Governance & Compliance (`140_*.sql`)

_Goal: Close remaining operational gaps — operator audit trails, multi-admin management, global outage kill-switches, unlinked-user/invite rescue, portal debugging, and Meta GDPR queue inspection._

### 3.1 Migration `140_super_admin_ops_and_governance.sql`

Create `supabase/migrations/140_super_admin_ops_and_governance.sql` (idempotent):

1. **`super_admin_audit_logs` table (service-role only, RLS enabled with zero tenant policies):**
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `operator_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL`
   - `operator_email text`
   - `action text NOT NULL` (e.g., `tenant.updated`, `tenant.trial_extended`, `tenant.stripe_synced`, `whatsapp.provisioned`, `whatsapp.reset`, `ai.settings_updated`, `queue.remediated`, `cron.triggered`, `user.rescued`, `platform_admin.added`, `platform_admin.removed`, `kill_switch.updated`)
   - `target_account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL`
   - `target_entity text`, `target_id text`, `metadata jsonb NOT NULL DEFAULT '{}'::jsonb`, `ip_address text`, `created_at timestamptz NOT NULL DEFAULT now()`
   - Index `(created_at DESC)` and `(target_account_id, created_at DESC)`.
2. **Extend `platform_settings` (`id = 'default'`):**
   - `ai_auto_reply_enabled boolean NOT NULL DEFAULT true`
   - `broadcasts_enabled boolean NOT NULL DEFAULT true`
   - `social_publishing_enabled boolean NOT NULL DEFAULT true`
   - `maintenance_banner_message text`
   - `maintenance_banner_tone text CHECK (maintenance_banner_tone IS NULL OR maintenance_banner_tone IN ('info', 'warning', 'critical'))`
   - `maintenance_banner_active boolean NOT NULL DEFAULT false`
3. Update `supabase/ci/verify-schema.sql` (inside the single `DO $$ ... $$;` block) and `docs/agent/SCHEMA_REFERENCE.md`.

### 3.2 Super Admin Audit Logger & Operator Management

- **Helper (`src/lib/super-admin/audit.ts` + `.test.ts`):**
  - `recordSuperAdminAudit(...)` (best-effort insert into `super_admin_audit_logs` via `getSuperAdminClient()`, reusing `extractClientIp` from `src/lib/audit/log.ts`).
  - Wire `recordSuperAdminAudit()` into **all** mutating `/api/super-admin/*` routes (`tenants/[accountId]` PATCH/sync-stripe, `whatsapp/[accountId]` POST/PATCH/DELETE, `ai-settings` PATCH, `queues/[kind]/[id]` POST, `crons/run` POST, `admins` POST/DELETE, `support/*`).
- **Operator Management (`GET/POST/DELETE /api/super-admin/admins` + `.test.ts`):**
  - List `platform_admins` rows + `.env` `SUPER_ADMIN_EMAILS` bootstrap entries (marked read-only/env-managed so operators know why they can't be deleted via SQL).
  - `POST`: look up `auth.users` by email via `admin.auth.admin.listUsers` (or `profiles`), verify email exists, insert into `platform_admins`, and audit log.
  - `DELETE`: remove a `platform_admins` row (preventing self-removal if it would leave zero admins).

### 3.3 Customer Support & Onboarding Rescue (`support-rescue-tab.tsx`)

- **User & Invite Rescue (`GET /api/super-admin/support/users?q=` + `POST /api/super-admin/support/users/rescue`):**
  - Search `auth.users` & `profiles` by email or user ID to spot:
    - **Unlinked users** (`auth.users` row exists without a `profiles.account_id` / `account_role`, which triggers `AccountAccessAlert` in the tenant UI).
    - **Pending/expired invitations** (`account_invitations` where `accepted_at IS NULL`).
  - Rescue actions:
    - **Attach / Create Personal Workspace** for an orphaned `auth.users` record (mirrors `handle_new_user` / `remove_account_member` pattern).
    - **Revoke / Re-issue Invite** for a workspace.
    - **Toggle Agent Availability** (`profiles.is_available`) when an agent gets stuck unavailable.
- **Portal & Inbound-Email Debugger (`GET /api/super-admin/support/portals/[accountId]` + `POST .../test-lead`):**
  - Inspect `accounts.inbound_email_prefix`, `accounts.portal_connections`, and `api_keys` (`key_prefix`, `scopes`, `last_used_at`, `revoked_at`) — no hashes or plaintext keys.
  - Allow support to inject a synthetic test lead through `ingestLead()` (`src/lib/integrations/ingest-lead.ts`) marked `isTest: true` to verify routing rules (`lead_routing_rules`) and flow triggers for a struggling customer.

### 3.4 Global Kill-Switches, Incident Banner & Meta GDPR Queue (`governance-tab.tsx`)

- **Global Kill-Switches & Incident Banner:**
  - Extend `PATCH /api/super-admin/ai-settings` (or add `PATCH /api/super-admin/platform-settings`) to update `ai_auto_reply_enabled`, `broadcasts_enabled`, `social_publishing_enabled`, and `maintenance_banner_*`.
  - Enforce kill-switches gracefully in:
    - `src/lib/ai/auto-reply.ts` (skip auto-reply cleanly when `ai_auto_reply_enabled === false`)
    - `src/app/api/whatsapp/broadcast/route.ts` (return `503` maintenance message when `broadcasts_enabled === false`)
    - `src/app/api/social/publish/route.ts` (return `503` when `social_publishing_enabled === false`)
  - Surface active `maintenance_banner_*` via a lightweight public/authed read endpoint (`GET /api/platform/status`, cached briefly) rendered in `DashboardShell` (`src/app/(dashboard)/dashboard-shell.tsx`) above `{children}` when `maintenance_banner_active === true`.
- **Meta GDPR Deletion Queue Viewer (`GET /api/super-admin/compliance/deletions`):**
  - Read `data_deletion_requests` (`confirmation_code`, `platform`, `platform_user_id`, `status`, `affected_accounts`, `requested_at`, `completed_at`) so operators can verify Meta automated data deletion callbacks (`POST /api/meta/data-deletion`).

**Sprint 3 Definition of Done:** Migration 140 verified in `verify-schema.sql` & `SCHEMA_REFERENCE.md`, all mutating super-admin actions write to `super_admin_audit_logs`, kill-switches and incident banner tested end-to-end, full i18n parity + `typecheck`, `lint`, `format:check`, `messages.test.ts`, and `vitest run` pass.

---

## Suggested Prompt to Start Any Sprint in a New Conversation Window

> _"Read `@[AGENT_MASTER_CONTEXT.md]`, `@[docs/agent/ARCHITECTURE.md]`, `@[docs/agent/SCHEMA_REFERENCE.md]`, `@[docs/agent/AGENT_GUARDRAILS.md]`, and `@[SUPER_ADMIN_IMPLEMENTATION_PLAN.md]`. Execute **Sprint X** cleanly without breaking existing functionality, and verify with `npm run typecheck && npm run lint && npm run format:check && npx vitest run src/i18n/messages.test.ts && npm run test`."_
