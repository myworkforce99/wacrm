---
kanban-plugin: basic
---

## To Do

- [ ] **P0: Verify `gpt-5.4-mini` default AI model ID against OpenAI API** #p0 #ai
  - `gemini-3.5-flash-lite` was verified live against Google Gemini `v1beta/models` on 2026-12-27; verify `gpt-5.4-mini` in `src/lib/ai/defaults.ts` if using OpenAI
- [ ] **P0: Finalize single visual set and remove `temp_wacrm_svgs.js`** #p0 #ui
  - `<VisualSetFloatingToggle />` is gated behind `process.env.NODE_ENV === 'development'` in `src/app/layout.tsx`
  - Choose one final visual set (`chat` or `external`) in `src/hooks/use-visual-set.tsx` and delete `temp_wacrm_svgs.js`
- [ ] **P1: Configure Hostinger DNS for `app.smartshiftnow.com`** #dns #infra
  - Add `A` (or `CNAME`) record in Hostinger DNS for `app.smartshiftnow.com` pointing to the `wacrm` VPS / cloud server IP
  - Verify SSL/TLS certificate (Let's Encrypt / Reverse Proxy / Cloudflare) resolves `https://app.smartshiftnow.com` cleanly
- [ ] **P1: Redeploy `smartshift` landing website to Firebase Hosting** #firebase #smartshift
  - Run `npm run build && firebase deploy --only hosting` inside `/home/ayush/Documents/Projects/smartshift`
  - Verify `https://smartshiftnow.com/products`, `/privacy`, `/terms`, `/data-deletion`, and navbar `CRM Login` links live
- [ ] **P1: Deploy `wacrm` with production `.env` secrets & `SmartShift CRM` branding vars** #env #infra #super-admin
  - Set `NEXT_PUBLIC_SITE_URL=https://app.smartshiftnow.com`, `NEXT_PUBLIC_APP_NAME=SmartShift CRM`, `NEXT_PUBLIC_APP_DOMAIN=app.smartshiftnow.com`, `NEXT_PUBLIC_PARENT_SITE_URL=https://smartshiftnow.com`, `NEXT_PUBLIC_SUPPORT_EMAIL=contact@smartshiftnow.com`, and `ALLOWED_INVITE_HOSTS=app.smartshiftnow.com`
  - Set `SUPER_ADMIN_EMAILS`, `PLATFORM_AI_PROVIDER`, `PLATFORM_AI_MODEL`, `OPENAI_EMBEDDINGS_API_KEY`, `BILLING_COOKIE_SECRET`, and `META_LEADS_VERIFY_TOKEN` (keep `rebel-tipping-prenatal.ngrok-free.dev` only in local `.env.local`)
- [ ] **P1: Finalize Supabase Auth URLs & production readiness (`eielslitcyiknuupzwcf`)** #supabase #auth
  - Migrations `001`–`147` and `platform_settings` defaults are already applied; verify `supabase/ci/verify-schema.sql` and `supabase/ci/verify-rls-isolation.sql`
  - Keep `rebel-tipping-prenatal.ngrok-free.dev/auth/callback` and `http://localhost:3000/auth/callback` in Redirect URLs during local dev; add `https://app.smartshiftnow.com/auth/callback` (`https://app.smartshiftnow.com/**`) and switch Site URL to `https://app.smartshiftnow.com` once DNS is live
  - Confirm Pro tier + Supavisor pooling, custom SMTP, and daily backups before pilot onboarding
- [ ] **P2: Set up Inbound Email subdomain (`inbound.smartshiftnow.com`) or disable UI tile** #dns #integrations
  - Add MX / Cloudflare Email Worker / Resend / Postmark forwarder for `inbound.smartshiftnow.com` -> `POST https://app.smartshiftnow.com/api/webhooks/inbound-email`
  - Set `INBOUND_EMAIL_DOMAIN=inbound.smartshiftnow.com` + `INBOUND_EMAIL_WEBHOOK_SECRET`
- [ ] **P2: Post-Pilot final product naming checklist (when permanent SaaS name is chosen)** #branding #future
  - Update `NEXT_PUBLIC_APP_NAME` / `NEXT_PUBLIC_APP_SHORT_NAME` (or `/super-admin` branding) without changing `app.smartshiftnow.com` DNS or Meta webhooks unless migrating domains
  - Update `smartshift/businessConfig.ts`, `smartshift/pages/ProductsPage.tsx`, and Meta App Display Name if rebranding publicly

## Doing

## Blocked / Human Ops

- [ ] **Ops: Complete Meta App Dashboard cutover, App Review & Tech Provider Onboarding (`1453687860214080`)** #meta #compliance
  - Verified via Meta MCP: Business Verification passes (`true`), compliance status `compliant` (`0` violations), use cases `WHATSAPP_BUSINESS_MESSAGING`, `PAGES_API`, and `INSTAGRAM_BUSINESS` configured
  - **App Settings > Basic:** Change `contact_email` (`smartshift.ss@gmail.com`) -> `contact@smartshiftnow.com` and verify; add `smartshiftnow.com` & `app.smartshiftnow.com` to App Domains; align Privacy/Terms URLs to `https://smartshiftnow.com/privacy` & `https://smartshiftnow.com/terms` (keep `https://smartshiftnow.com/data-deletion`)
  - **Facebook Login for Business:** Append `https://app.smartshiftnow.com/api/social/callback` (OAuth Redirect URIs) and `https://app.smartshiftnow.com/` (Allowed Domains for JS SDK) alongside ngrok during dev, then remove ngrok before final App Review submission
  - **Webhooks & Cutover:** Switch WhatsApp Cloud API (`whatsapp_business_account`) and Meta Lead Ads webhooks from ngrok to `https://app.smartshiftnow.com/api/whatsapp/webhook` and `/api/webhooks/meta-leads`
  - **App Review & Live:** Request Advanced access for `whatsapp_business_messaging`, `whatsapp_business_management`, Pages, Instagram, and Lead Ads scopes (lifts 10-customer / 7-day Embedded Signup cap), verify Embedded Signup + Social `config_id`s, and publish App Live
- [ ] **Ops: Configure Live Stripe Products, Prices & Webhook** #ops #stripe
  - Create Starter/Growth/Pro products in Stripe, enable Customer Portal, register `https://app.smartshiftnow.com/api/billing/webhook`, and set `STRIPE_*` env vars
- [ ] **Ops: Enable GitHub Branch Protection & Production Monitoring** #ops #ci
  - Require `CI` and `Migrations` status checks + `@myworkforce99` CODEOWNERS review on `main`
  - Add uptime monitor on `GET https://app.smartshiftnow.com/api/health` and verify Sentry DSN error tracking
- [ ] **QA: Production Cutover & Physical Device Smoke Test (`app.smartshiftnow.com` + `smartshiftnow.com`)** #qa #pilot
  - Verify `https://smartshiftnow.com` -> `CRM Login` / `Create Pilot Workspace` -> `app.smartshiftnow.com/login` & `/signup`, `/` redirect, `/privacy` & `/terms` -> `smartshiftnow.com`, and `/data-deletion?code=DEL-2026-TEST` status lookup
  - Verify signup -> trial expiry -> Embedded Signup v4 -> 24h window -> Social OAuth callback -> `contact@smartshiftnow.com` links -> Stripe checkout/sync -> `/super-admin` on Android, iOS Safari PWA, and 3G throttling (`docs/agent/PILOT_GO_NO_GO.md`)

## Done

- [x] **Code: Update `wacrm` default branding to `SmartShift CRM`, `app.smartshiftnow.com`, and `contact@smartshiftnow.com`** #branding #wacrm
  - Updated `src/lib/brand.ts`, `src/lib/brand.test.ts`, `.env.local.example`, `src/components/visuals/external-svgs.tsx`, and all 5 locale files (`messages/{en,es,pt,ko,hi}.json`)
- [x] **Code: Keep `wacrm` (`app.smartshiftnow.com`) as a clean, non-indexed CRM app host** #routing #seo #wacrm
  - Replaced `src/app/page.tsx` marketing landing page with `/dashboard` (authenticated) / `/login` (unauthenticated) server redirect
  - Redirected `/privacy`, `/terms`, and bare `/data-deletion` to `https://smartshiftnow.com/*` while preserving `/data-deletion?code=...` for Meta callback verification
  - Updated `src/app/robots.ts` (`disallow: ['/']`), `src/app/sitemap.ts` (`[]`), `src/app/seo.test.ts`, `src/components/layout/support-dialog.tsx`, `src/components/legal/legal-page-shell.tsx`, `src/lib/legal/compliance-docs.ts`, and auth footers (`login/page.tsx`, `signup-wizard.tsx`)
- [x] **Code: Align `smartshift` (`smartshiftnow.com`) with `app.smartshiftnow.com` pilot launch & `contact@smartshiftnow.com`** #smartshift #compliance
  - Updated `businessConfig.ts`, `index.html`, `Navbar.tsx`, `Footer.tsx`, `HomePage.tsx`, `ProductsPage.tsx`, and fixed the Meta Data Deletion callback docs in `DataDeletionPage.tsx` to `POST https://app.smartshiftnow.com/api/meta/data-deletion`
- [x] **DB & Ops Check: Sync Supabase `platform_settings`, audit Meta App (`1453687860214080`), and gate dev visual toggle** #supabase #meta #ui
  - Synced `public.platform_settings` (`id = 'default'`) in project `eielslitcyiknuupzwcf` with `SmartShift CRM`, `contact@smartshiftnow.com`, `app.smartshiftnow.com`, `allowed_invite_hosts` (including ngrok + localhost for dev), Meta App/Config IDs, and verified `gemini-3.5-flash-lite` live on Gemini API
  - Gated `<VisualSetFloatingToggle />` behind `process.env.NODE_ENV === 'development'` in `src/app/layout.tsx`
- [x] **QA: Local Browser Verification via Chrome DevTools (`localhost:3000` & `localhost:5173`)** #qa #browser
  - Verified `/` -> `/login` redirect, `/signup`, `/data-deletion?code=DEL-2026-TEST`, `/api/platform/status` JSON branding, and all `smartshift` links and Section 7/8 compliance specs with 0 app console errors
- [x] **P2: Verify Stripe `payment_method_types` for Indian/global checkout** #p2 #billing
  - Updated `src/app/api/billing/checkout/route.ts` to omit `payment_method_types` by default (using Stripe Dashboard Dynamic Payment Methods for INR/USD cards, UPI, and wallets) with an optional `STRIPE_PAYMENT_METHOD_TYPES` override, and added unit tests
- [x] **P2: Clean up compliance docs (`PRIVACY_POLICY.md`, `TERMS_OF_SERVICE.md`)** #p2 #legal
  - Removed unrelated verticals (`Education`, `Solar`, `Architecture`) across `docs/meta-compliance/` and updated effective/last-updated dates to December 25, 2026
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
  - Extended `CronRunSchema`, `CRON_HANDLERS`, `CRON_URLS`, `CronJobName`, `triage-queues-tab.tsx`, and locale files with `automations` and `flows`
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
  - Added migrations `141_trial_and_plan_catalog.sql` and `142_india_default_formats.sql` (`platform_settings` trial defaults, `plan_configs` table seeded with `INR` `₹2,499/₹5,999/₹14,999`, updated `handle_new_user()` with `INR`/`Asia/Kolkata` + trial expiry) and updated `docs/agent/SCHEMA_REFERENCE.md` + `supabase/ci/verify-schema.sql`
  - Added Super Admin Plans & Trials UI (`/super-admin?tab=plans`, `/api/super-admin/billing-config`), public catalog `/api/platform/plans`, live gating/SSR pricing/quotas/India date & currency formats across app, analytics, and landing page
- [x] **Verify TypeScript, ESLint, Prettier, Vitest (219 suites / 1,639 tests), and `smartshift` Vite production build** #verified

%% kanban:settings
{"kanban-plugin":"basic","show-checkboxes":true,"set-view":"board"}
%%
