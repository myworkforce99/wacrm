---
kanban-plugin: basic
---

## To Do

## Doing

## Blocked / Human Ops

- [ ] **P0: Verify and fix default AI model IDs in `src/lib/ai/defaults.ts`** #p0 #ai
  - Replace/verify `AI_PROVIDER_DEFAULT_MODEL` (`gemini-3.5-flash-lite`, `gpt-5.4-mini`) against live provider APIs (e.g. `gemini-2.5-flash`, `gpt-4o-mini`)
  - Update `src/lib/ai/platform.test.ts` if defaults change
- [ ] **P0: Remove dev VisualSetFloatingToggle from production layout** #p0 #ui
  - Remove `<VisualSetFloatingToggle />` from `src/app/layout.tsx` (or gate behind `NODE_ENV === 'development'`)
  - Choose one final visual set (`chat` or `external`) in `src/hooks/use-visual-set.tsx` and delete `temp_wacrm_svgs.js`
- [ ] **Ops: Provision Production Supabase Project (Pro tier + Supavisor)** #ops #supabase
  - Apply migrations `001`–`142+`, verify with `supabase/ci/verify-schema.sql` and `supabase/ci/verify-rls-isolation.sql`
  - Configure Auth Site URL, Redirect URL (`https://<domain>/auth/callback`), custom SMTP, and daily backups
- [ ] **Ops: Complete Meta App Business Verification, App Review & Tech Provider Onboarding** #ops #meta
  - Required to lift the 10 customers / rolling 7 days Embedded Signup cap
  - Request Advanced access for `whatsapp_business_messaging`, `whatsapp_business_management`, Pages, Instagram, and Lead Ads scopes
  - Set Privacy/Terms/Data Deletion URLs, OAuth redirect URIs, Embedded Signup + Social `config_id`s, webhook subscriptions, and publish app Live
- [ ] **Ops: Configure Live Stripe Products, Prices & Webhook** #ops #stripe
  - Create Starter/Growth/Pro products in Stripe, enable Customer Portal, register `https://<domain>/api/billing/webhook`, and set `STRIPE_*` env vars
- [ ] **Ops: Configure Production `.env` Secrets & Branding Vars** #ops #env
  - Set `SUPER_ADMIN_EMAILS`, `PLATFORM_AI_PROVIDER`, `PLATFORM_AI_MODEL`, `OPENAI_EMBEDDINGS_API_KEY`, `BILLING_COOKIE_SECRET`, `META_LEADS_VERIFY_TOKEN`, and all `NEXT_PUBLIC_APP_*` brand/legal env vars
- [ ] **Ops: Set up Inbound Email Capture MX / Worker (or disable UI tile)** #ops #integrations
  - Deploy Cloudflare Email Worker / Postmark / Resend forwarder to `POST /api/webhooks/inbound-email` with `INBOUND_EMAIL_DOMAIN` + `INBOUND_EMAIL_WEBHOOK_SECRET`
- [ ] **Ops: Enable GitHub Branch Protection & Monitoring** #ops #ci
  - Require `CI` and `Migrations` status checks + `@myworkforce99` CODEOWNERS review on `main`
  - Add uptime monitor on `GET /api/health` and error tracking (e.g. Sentry)
- [ ] **QA: Run End-to-End Pilot Smoke Test & Physical Device Checklist** #qa #pilot
  - Verify signup → trial expiry → Embedded Signup v4 → 24h window → Stripe checkout/sync → `/super-admin` on Android, iOS Safari PWA, and 3G throttling (`docs/agent/PILOT_GO_NO_GO.md`)

## Done

- [x] **P2: Verify Stripe `payment_method_types` for Indian/global checkout** #p2 #billing
  - Updated `src/app/api/billing/checkout/route.ts` to omit `payment_method_types` by default (using Stripe Dashboard Dynamic Payment Methods for INR/USD cards, UPI, and wallets) with an optional `STRIPE_PAYMENT_METHOD_TYPES` override, and added unit tests
- [x] **P2: Clean up compliance docs (`PRIVACY_POLICY.md`, `TERMS_OF_SERVICE.md`)** #p2 #legal
  - Removed unrelated verticals (`Education`, `Solar`, `Architecture`) across `docs/meta-compliance/` and updated effective/last-updated dates to December 25, 2026
- [x] **P2: Add `src/app/sitemap.ts` and `src/app/robots.ts`** #p2 #seo
  - Added `src/app/sitemap.ts` (`/`, `/privacy`, `/terms`, `/data-deletion`) and `src/app/robots.ts` (disallowing `/super-admin`, `/dashboard`, `/api`, and authenticated routes) with unit tests in `src/app/seo.test.ts`
- [x] **P2: Update `.env.local.example` with all undocumented env vars** #p2 #dx
  - Documented `NEXT_PUBLIC_META_*`, `META_SOCIAL_CONFIG_ID`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `INBOUND_EMAIL_WEBHOOK_SECRET`, `META_LEADS_VERIFY_TOKEN`, `BILLING_COOKIE_SECRET`, `STRIPE_PAYMENT_METHOD_TYPES`, `HOST_PORT`, and all `NEXT_PUBLIC_APP_*` / `NEXT_PUBLIC_*` branding vars
- [x] **P2: Remove tracked scratch, audit, and debug files from Git** #p2 #cleanup
  - Removed `audit/`, `scratch/`, `eslint-report.json`, `patch_step2.py`, `query_contacts.js`, `scratch_query.js`, `test-order.ts`, `test-query.js`, `test-query2.js`, `test_view.js`, `test_leads_import.csv` from Git and replaced `window.location.href = '/login'` with `useRouter().push('/login')` in `billing-actions.tsx` and `unlinked-workspace-state.tsx`
- [x] **P1: Implement actual delivery for `/api/cron/weekly-report`** #p1 #cron
  - Delivered weekly KPI summaries via deduplicated in-app `notifications` and `sendPushToUser()` (`/dashboard`) to workspace admins and owners
- [x] **P1: Deduplicate daily stale-lead tasks and notifications** #p1 #cron
  - Updated `src/app/api/cron/stale-leads/route.ts` to skip duplicate tasks/notifications when an open stale-lead follow-up task already exists for the contact (or same-run duplicate deals)
- [x] **P1: Purge Supabase Storage files on workspace deletion (`DELETE /api/account`)** #p1 #gdpr #storage
  - Added recursive `purgeAccountStorage()` across `chat-media`, `social-media`, `flow-media`, and `avatars` inside `src/app/api/account/route.ts`
- [x] **P1: Align deployment configs (Docker/VPS vs Vercel vs Hostinger)** #p1 #infra
  - Standardized on Docker/VPS (Oracle Cloud Always Free Ampere A1 / Linux VPS): forwarded all `NEXT_PUBLIC_*` build args in `Dockerfile`, `docker-compose.yml`, and `.github/workflows/deploy.yml` (with multi-arch `linux/amd64,linux/arm64` + `ci.yml` `workflow_call` gate), pointed healthcheck to `/api/health`, added `scripts/cron-ping.sh` for all 6 cron endpoints, and aligned `README.md`, `docs/docker.md`, and `docs/SCALING_CAPACITY_AND_COST_MANAGEMENT_GUIDE.md`
- [x] **P1: Deduplicate Social Post scheduler (`pg_cron` vs `/api/cron/social-posts`)** #p1 #infra #social
  - Added and applied migration `143_disable_pg_cron_social_scheduler.sql` to unschedule `pg_cron` job `social-post-scheduler`, leaving `/api/cron/social-posts` as the single canonical scheduler
- [x] **P1: Add `automations` and `flows` jobs to Super Admin manual cron runner** #p1 #super-admin
  - Extended `CronRunSchema`, `CRON_HANDLERS`, `CRON_URLS`, `CronJobName`, `triage-queues-tab.tsx`, and all 4 locale files (`messages/{en,es,ko,pt}.json`) with `automations` and `flows`
- [x] **P1: Fix Social OAuth multi-page cookie size limit** #p1 #social
  - Added migration `144_social_oauth_pending_selections.sql` and updated `src/lib/social/oauth-page-selection.ts`, `src/app/api/social/callback/route.ts`, and `src/app/api/social/select-page/route.ts` to store encrypted multi-page candidate payloads server-side behind a <200-byte HMAC-signed cookie reference
- [x] **P0: Fix Web Push payload structure and notification click URL** #p0 #push #inbox
  - Updated `src/app/api/whatsapp/webhook/route.ts` to link to `/inbox?c=${conversation.id}` and added `/site-visits` deep links in `src/app/api/cron/site-visits/route.ts`
  - Aligned `src/lib/push/index.ts` payload (`{ title, body, data: { url } }`) with `public/sw.js` (`event.notification.data?.url`) and replaced `'mailto:admin@wacrm.example.com'` with `APP_SUPPORT_EMAIL` from `@/lib/brand`
- [x] **P0: Enforce admin role on broadcast resume endpoint** #p0 #rbac #security
  - Changed `requireRole('agent')` to `requireRole('admin')` in `src/app/api/whatsapp/broadcast/[id]/resume/route.ts` to match `POST /api/whatsapp/broadcast` and `canCreateBroadcast`
- [x] **P0: Gate `/api/v1/*` and Social routes by plan tier (`api_access`, `social_media`)** #p0 #billing #security
  - Enforced `hasLivePlanFeature(accountRow.plan_tier, 'api_access')` inside `requireApiKey()` (`src/lib/auth/api-context.ts`) so downgraded accounts cannot use existing keys
  - Enforced `requireLiveFeature(account, 'social_media')` in `src/app/api/social/generate-caption/route.ts` and `src/app/api/social/publish/route.ts` (for both user and internal calls)
- [x] **P0: Block paused/canceled/expired-trialing tenants on webhooks, crons, and engines** #p0 #billing #security
  - Added `checkAccountSubscriptionBlocked()` & `getBlockedAccountIds()` in `src/lib/billing/entitlements.ts` and enforced them in `src/app/api/webhooks/inbound-email/route.ts`, `src/app/api/portal/webhook/route.ts`, and `src/app/api/webhooks/meta-leads/route.ts`
  - Skipped blocked accounts in `src/app/api/automations/cron/route.ts`, `src/app/api/flows/cron/route.ts`, `src/lib/flows/engine.ts`, `src/lib/automations/engine.ts`, and `src/app/api/cron/weekly-report/route.ts`
- [x] **P2: Sync stale migration & stage references in project docs (`AGENT_MASTER_CONTEXT.md`, `AGENT_GUARDRAILS.md`, `ARCHITECTURE.md`, `SCHEMA_REFERENCE.md`, `RE_ONBOARDING_PRESETS.md`)** #p2 #docs
- [x] **P0: Set real trial expiry (`current_period_end`) on new signups & Super Admin Plans/Trials + INR India-first defaults** #p0 #billing #migration
  - Added migrations `141_trial_and_plan_catalog.sql` and `142_india_default_formats.sql` (`platform_settings` trial defaults, `plan_configs` table seeded with `INR` `₹2,499/₹5,999/₹14,999`, updated `handle_new_user()` with `INR`/`Asia/Kolkata` + trial expiry without backfilling existing dev accounts `current_period_end`) and updated `docs/agent/SCHEMA_REFERENCE.md` + `supabase/ci/verify-schema.sql`
  - Added Super Admin Plans & Trials UI (`/super-admin?tab=plans`, `/api/super-admin/billing-config`), public catalog `/api/platform/plans`, live gating/SSR pricing/quotas/India date & currency formats across app, analytics, and landing page, and verified live on `localhost:3000` + Supabase
- [x] **Verify TypeScript, ESLint, Prettier, Vitest (205 suites / 1,575 tests), and Next.js production build** #verified
- [x] **Complete full pre-pilot production audit and create Unified Kanban board (`PILOT_PRODUCTION_BOARD.md`)** #verified

%% kanban:settings
{"kanban-plugin":"basic","show-checkboxes":true,"set-view":"board"}
%%
