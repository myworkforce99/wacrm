# Commercial SaaS Hardening & Productionization Plan

> **Purpose:** Convert this fork of `ArnasDon/wacrm` (an open-source, self-hostable developer CRM template) into a **commercial multi-tenant Real Estate SaaS product** with zero regressions to existing production-grade CRM workflows.
>
> **Target Executor:** Gemini coding agent in a fresh conversation window. Execute **one Phase (or sub-section) per session / PR** — never bundle unrelated phases together.

---

## 0. Mandatory Pre-Flight & Zero-Regression Guardrails (Read Every Session)

Before editing a single line of code in a new conversation window, the agent **MUST** read and obey:

1. [`AGENT_MASTER_CONTEXT.md`](./AGENT_MASTER_CONTEXT.md) — architecture, 3 ID spaces (`accounts.id`, `profiles.id`, `auth.users.id`), RBAC predicates, Meta 24h window, i18n parity, and UI/UX standards.
2. [`docs/agent/ARCHITECTURE.md`](./docs/agent/ARCHITECTURE.md) — stack versions (Next.js 16.3.5, React 19.2.4, Tailwind v4, `@base-ui/react` UI kit — **never import `@radix-ui/*`**), directory map, and code conventions.
3. [`docs/agent/SCHEMA_REFERENCE.md`](./docs/agent/SCHEMA_REFERENCE.md) — live table inventory and migration state (currently `136_ai_gemini_provider.sql`; new migrations start at **`137_*.sql`**).
4. [`docs/agent/AGENT_GUARDRAILS.md`](./docs/agent/AGENT_GUARDRAILS.md) — protected files (`supabase/migrations/001..136`, existing RLS policies, `src/middleware.ts` `withRefreshedCookies`, `src/lib/rate-limit.ts`, `src/lib/auth/roles.ts`, `AGENTS.md`).

### Non-Negotiable Execution Rules

- **Reconnaissance first:** Before touching any directory, read 2–3 adjacent files in that directory and inspect all callers/consumers (`grep -rn`) so you preserve existing contracts, types (`src/types/index.ts`), and side effects.
- **Database immutability:** NEVER edit or renumber `supabase/migrations/001_*.sql` through `136_*.sql`. All schema changes require a strictly incremented `137_*.sql` migration + updating `docs/agent/SCHEMA_REFERENCE.md` and `supabase/ci/verify-schema.sql`.
- **Tenant isolation:** Every account-scoped table MUST use `is_account_member(account_id, min_role?)` RLS. Every service-role query (`supabaseAdmin()`) MUST explicitly scope by `account_id` and validate foreign keys (`contact_id`, `property_id`, etc.) belong to that same `account_id`.
- **RBAC discipline:** Never compare role strings inline (`role === 'admin'`). Always use predicates in `src/lib/auth/roles.ts` (`requireRole(...)` on backend, `useCan(...)` / `can*(role)` on frontend).
- **4-Locale i18n parity:** Zero hardcoded English in JSX. Every user-facing string must live in `messages/en.json`, `messages/es.json`, `messages/ko.json`, and `messages/pt.json` with identical keys and ICU tokens.
- **Co-located tests:** Every API route or `lib/` behavior change requires updating or adding a co-located `.test.ts` file.
- **Definition of Done (run after EVERY section before concluding):**
  ```bash
  npm run typecheck
  npm run lint
  npm run format:check
  npx vitest run src/i18n/messages.test.ts
  npm run test
  ```

---

## Priority Overview (10 Audit Areas Mapped into 6 Phases)

| Phase       | Priority          | Focus                                                            | Audit Areas Covered                                                                        |
| :---------- | :---------------- | :--------------------------------------------------------------- | :----------------------------------------------------------------------------------------- |
| **Phase 0** | **P0 (Critical)** | Security, Multi-Tenancy & Production Bug Fixes                   | Security Hardening + Critical Bugs blocking safe multi-tenancy                             |
| **Phase 1** | **P1 (High)**     | Complete Removal & Rebranding of Template/Demo Artifacts         | Area 1: Complete Removal + Rebranding                                                      |
| **Phase 2** | **P1 (High)**     | Platform-Managed AI, Embedded-Only WA & Super Admin Panel        | Area 2: Shift to Super Admin / `.env` + AI & Support Ops                                   |
| **Phase 3** | **P2 (High)**     | Billing Lifecycle, Plan-Tier Gating & Quota Metering             | Area 4: Plan Gating, Quotas & Stripe Webhook Fixes                                         |
| **Phase 4** | **P2 (Medium)**   | Core Tenant UI/UX Polish, Real-Estate Flows & Bug Fixes          | Area 3: UI/Feature Updates (Nav, Social, Integrations, Flows, Automations, KB, Inbox)      |
| **Phase 5** | **P3 (Medium)**   | Public Legal/Marketing Routes, Offboarding, i18n & Observability | Areas 5–10: Legal/Meta Review, Offboarding, Runtime Locale/TZ, Health/Audit Logs, Branding |

---

## Phase 0 (P0) — Critical Security, Multi-Tenancy & Production Bug Fixes

_Goal: Close existing security vulnerabilities, cross-tenant data hazards, and production runtime bugs before exposing the platform to paying tenants._

### 0.1 Remove Hardcoded Demo Fallback in Gemini Provider

- **Problem:** `src/lib/ai/providers/gemini.ts` (lines 76–141) intercepts HTTP `402` / `'prepayment credits'` errors, returns fake `'OK'` on health checks, and fabricates replies naming **`Apex Horizon Realty`** and **`Apex Grandeur — 3BHK Lake View`** (`₹1.65 Cr`, `RERA P51800028911`) to real customer conversations.
- **Action:** Remove the fake 402 fallback branch in `src/lib/ai/providers/gemini.ts` so `providerHttpError('Google Gemini', res)` throws a real `AiError`. Update `src/lib/ai/providers/gemini.test.ts` and `src/lib/ai/copilot-integration.test.ts` accordingly so tests verify real error handling instead of hardcoded demo strings.

### 0.2 Enforce Admin RBAC on WhatsApp Template Edit & Delete

- **Problem:** `src/app/api/whatsapp/templates/[id]/route.ts` (`PATCH` lines 59–81, 146–193; `DELETE` lines 255–317) resolves `account_id` from `profiles` without calling `requireRole('admin')` or `canEditSettings(role)`, and mutates/deletes Meta templates via Graph API _before_ RLS runs on `message_templates`. Any `agent` or `viewer` can alter live Meta templates.
- **Action:** Replace manual profile lookup with `requireRole('admin')` from `@/lib/auth/account` at the top of `PATCH` and `DELETE`, matching `submit/route.ts`, `sync/route.ts`, and `seed-starters/route.ts`. Add `src/app/api/whatsapp/templates/[id]/route.test.ts` testing `403` for `agent` and `viewer`.
- **Also fix template upsert conflict key:** In `src/app/api/whatsapp/templates/submit/route.ts` (lines 68–77), verify the DB unique index on `message_templates` (`account_id, name, language` vs `user_id, name, language`) and migrate the upsert `onConflict` target cleanly (adding a migration if needed) so two admins in the same account never collide.

### 0.3 Add Cryptographic CSRF Protection to Meta Social OAuth `state`

- **Problem:** `src/app/api/social/connect/route.ts` (line 40) encodes `state` as plain unsigned base64 JSON (`{ platform }`) with no nonce or session binding. `src/app/api/social/callback/route.ts` trusts it without verification.
- **Action:** Generate a CSPRNG nonce (`crypto.randomBytes(32).toString('hex')`), store an `HttpOnly`, `SameSite=Lax`, `Secure` short-lived cookie (or HMAC-signed token bound to `userId` + `accountId` using `ENCRYPTION_KEY`), and validate + clear it in `src/app/api/social/callback/route.ts`. Update `connect/route.test.ts` and `callback/route.test.ts`.

### 0.4 Stop Storing Plaintext Portal API Keys & Fix Inbound Webhook Tenant Lookups

- **Problem 1 (`portal-connections`):** `src/app/api/account/portal-connections/route.ts` (line 52) stores `api_key` in plaintext inside `accounts.portal_connections` JSONB and returns it in `GET`.
  - **Action:** Remove plaintext `api_key` persistence/return (portal webhook keys are already minted as SHA-256 hashes in `api_keys` via `portal-connections/key/route.ts`, storing only `key_prefix`). If any external outbound key is ever needed, encrypt with `encrypt()`/`decrypt()` and return only `has_key` / masked state.
- **Problem 2 (`inbound-email` full-table scan):** `src/app/api/webhooks/inbound-email/route.ts` (lines 47–51) `resolveAccountIdByPrefix` runs `await db.from('accounts').select('id')` (fetching every tenant in the DB) and filters in Node memory.
  - **Action:** Add a deterministic indexed lookup (e.g. a Postgres function / generated prefix column or `accounts.id::text LIKE prefix || '%'` / dedicated `inbound_email_token` column in a new migration `137+`) so resolution is an `O(1)` single-row DB lookup.
- **Problem 3 (`meta-leads` un-decrypted verify token & multi-account clash):** `src/app/api/webhooks/meta-leads/route.ts`:
  - `GET` (lines 42–53) compares `whatsapp_config.verify_token === verifyToken` without `decrypt()` (always fails because `config/route.ts` encrypts `verify_token`). Reuse the decryption pattern from `src/app/api/whatsapp/webhook/route.ts` (line 184).
  - `POST` (lines 104–110) uses `.maybeSingle()` on `social_accounts` for `platform_user_id = pageId`, which throws `PGRST116` and drops leads if two accounts ever link the same Page. Enforce uniqueness or handle deterministically with clear error logging.

### 0.5 Verify Foreign Key Ownership in Public API (`/api/v1/site-visits`)

- **Problem:** `src/app/api/v1/site-visits/route.ts` (and `[id]/route.ts`) uses `supabaseAdmin()` (which bypasses RLS) and validates UUID format via Zod, without verifying `contact_id` and `property_id` belong to `ctx.accountId`.
- **Action:** Query `contacts` and `properties` with `.eq('id', ...).eq('account_id', ctx.accountId).maybeSingle()` before insert/update; return `404`/`400` if missing. Expand `src/app/api/v1/site-visits/route.test.ts` to cover cross-tenant UUID rejection.

### 0.6 Harden Billing Middleware Cookie, `paused` Gate & Stripe Startup Guards

- **Problem:** `src/middleware.ts` (lines 150–209):
  - Stores `wacrm_sub_check` as an unsigned plaintext string (`${user.id}:${status}:${Date.now()}`) and skips gating when `status === 'paused'` (only checking `'canceled' || 'past_due'`).
  - `src/app/api/billing/webhook/route.ts` & `checkout/route.ts` fall back to `'sk_test_dummy'` and `''` webhook secrets.
- **Action:**
  - HMAC-sign the `wacrm_sub_check` cookie payload (using Web Crypto `crypto.subtle` — Edge-runtime safe!) and validate `cookieTime <= Date.now()` as well as expiry; gate `paused` alongside `canceled` and `past_due` (keep `withRefreshedCookies` pattern intact!).
  - Fail closed (`500` / error log) in billing routes if `STRIPE_SECRET_KEY` or `STRIPE_WEBHOOK_SECRET` is missing in production (`NODE_ENV === 'production'`).

### 0.7 Fix Settings Overview Tenant Scoping Bug

- **Problem:** `src/components/settings/settings-overview.tsx` (lines 87–100) filters `message_templates` and `tags` by `.eq('user_id', userId)` instead of `account_id`, showing incorrect counts to invited admins/owners.
- **Action:** Scope those count queries by `.eq('account_id', accountId)` (matching RLS and `SCHEMA_REFERENCE.md`).

**Phase 0 Definition of Done:** All 7 security/correctness fixes verified with unit tests + `typecheck`, `lint`, `format:check`, `vitest`.

---

## Phase 1 (P1) — Complete Removal & Rebranding of Open-Source / Template Artifacts

_Goal: Strip out every open-source template, Hostinger, demo-mode, and self-hoster-playbook artifact from user-facing routes._

### 1.1 Remove Demo Announcement Banner

- Remove `<AnnouncementBanner />` from `src/app/(dashboard)/layout.tsx` (line 31) and delete `src/components/layout/announcement-banner.tsx` (after verifying no other imports via `grep -rn AnnouncementBanner src/`).

### 1.2 Remove Interactive Self-Hoster Onboarding Playbook

- Delete `src/app/onboarding-playbook/page.tsx` (unauthenticated developer tool referencing `.env.local`, `wacrm-system-user`, `Skyline Realty`, and `docs/REAL_ESTATE_ONBOARDING_AND_WHATSAPP_SETUP_GUIDE.md`).
- Remove the `"Interactive Onboarding Playbook"` card linking to `/onboarding-playbook` in `src/components/settings/whatsapp-config.tsx` (lines 1339–1364).

### 1.3 Remove Step 3 `"General CRM (Coming Soon)"` Placeholder in Signup

- In `src/components/auth/signup-wizard.tsx` (lines 342–414), remove the non-functional Step 3 pipeline selector (`"General CRM (Coming Soon)"` disabled option) since the DB trigger already provisions the Real Estate pipeline automatically; adjust step numbers cleanly (Account → Connect WhatsApp → Invite Team).

### 1.4 Remove Hardcoded Demo Real Estate Copy in Playground

- In `src/components/agents/ai-playground.tsx`:
  - Remove `'Tell me about Apex Grandeur specs & pricing'` (line 40) and `'Apex Horizon Realty real estate sales co-pilot...'` (line 297).
  - Replace with dynamic tenant-aware context from the account's saved `system_prompt` (or generic neutral real-estate prompt templates via `next-intl`).

### 1.5 Rebrand Template Identity (`wacrm`, `ArnasDon`, `wacrm.tech`, `Hostinger`)

- Define your commercial product brand name + domain in one central constants module (e.g. `src/lib/brand.ts` or env-backed `NEXT_PUBLIC_APP_NAME`) and replace:
  - `src/app/layout.tsx` (lines 25–37): remove `'Self-hostable CRM template for WhatsApp.'`
  - `src/app/manifest.ts` (lines 4–11) and `src/app/icon.tsx` (replace Hostinger violet/comments and `wacrm` name with commercial branding)
  - `src/components/layout/sidebar.tsx` (lines 256–261)
  - `src/app/api/account/invitations/route.ts` (line 134): replace `'https://wacrm.tech'` fallback with `process.env.NEXT_PUBLIC_SITE_URL` fail-safe
  - `messages/{en,es,ko,pt}.json`: update `Sidebar.title` (`"CRM Template for WhatsApp"`), `AccountAccess.unlinkedBody` (`"On a self-hosted install..."`), and all `"wacrm"` mentions (e.g. `en.json` lines 1711, 1728, 1847–1848, 1919, 1943, 2176).
  - `src/app/api/whatsapp/config/route.ts` (lines 189, 393): replace user-facing `"Hostinger vs Vercel"` / `"wacrm user"` wording with clean support-friendly SaaS messages.
  - `src/components/settings/template-manager.tsx` & `en.json:1855-1856`: remove developer `dry_run` messaging from user-facing UI (keep `WHATSAPP_TEMPLATES_DRY_RUN` strictly for CI/automated tests).

**Phase 1 Definition of Done:** Zero matches for `ArnasDon`, `wacrm.tech`, `Hostinger`, `Agent Demo Mode`, `Apex Horizon`, `Apex Grandeur`, `CRM Template for WhatsApp`, or `/onboarding-playbook` in `src/` and `messages/`.

---

## Phase 2 (P1) — Shift Platform AI, Manual Infra & Ops to `.env` + Super Admin Panel

_Goal: Remove all developer/infra configuration from tenant UIs; operate AI and WABA support centrally via `.env` and an internal Super Admin dashboard._

### 2.1 Platform-Managed AI (Deprecate Tenant BYOK UI)

1. **Backend `.env` fallback + platform resolution (`src/lib/ai/config.ts`, `src/lib/ai/embeddings.ts`):**
   - Update `loadAiConfig()` and `loadEmbeddingsKey()` so when `ai_configs` has no tenant `api_key` / `embeddings_api_key` (or when platform-managed mode is active), it resolves credentials from server `.env` (`PLATFORM_AI_PROVIDER`, `PLATFORM_AI_MODEL`, `GEMINI_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY`, `OPENAI_EMBEDDINGS_API_KEY`) combined with the tenant's `system_prompt`, `is_active`, `auto_reply_enabled`, `auto_reply_max_per_conversation`, and `handoff_agent_id`.
   - Ensure `ai_configs.api_key` can be nullable (via migration `137_*.sql`!) so tenants can configure `system_prompt`, `is_active`, and `auto_reply_enabled` without supplying an API key.
   - Ensure **all** AI surfaces log usage to `ai_usage_log` (add `logAiUsage` in `src/lib/inbound-email/parser.ts` too).
2. **Simplify Tenant AI UI:**
   - Remove BYOK provider/key/model inputs and `AiUsageCard` (provider-key token cost view) from tenant-facing `/agents` (`src/app/(dashboard)/agents/page.tsx`) and `src/components/settings/ai-config.tsx`.
   - Keep only business-friendly tenant controls inside **"AI Assistant"** (either simplified `/agents` or a Settings tab):
     - **Assistant Toggle & Auto-Reply Rules** (`is_active`, `auto_reply_enabled`, `maxPerConversation`, `handoffAgentId`)
     - **Business Context & Instructions** (`system_prompt` with Real Estate placeholder copy — replacing `"Acme, a coffee-equipment store"`)
     - **Knowledge Base** (`AiKnowledgeCard`)
     - **Playground** (optional test chat using the platform model automatically — remove the cross-provider `AVAILABLE_MODELS` dropdown in `ai-playground.tsx` lines 45–64 that breaks when `selectedModel` doesn't match `config.provider`).

### 2.2 Simplify Tenant WhatsApp Setup (Embedded Signup Only)

- In `src/components/settings/whatsapp-config.tsx`:
  - Remove/hide from tenant UI: `"Advanced: Connect manually"` accordion (lines 1074–1295), Webhook Callback URL & Verify Token inputs, 4-step Meta Developer App tutorial (lines 1366–1476), raw `renderMetaDetails` trace/subcode dumps (lines 714–744), raw `registrationProbe.checks` keys (lines 928–939), `NEXT_PUBLIC_META_*` env-var error toast (line 269), and `mirror_inbound_media` toggle (lines 1300–1334 — default `mirror_inbound_media = true` on Embedded Signup in SaaS).
  - Keep for tenants: **Connect WhatsApp (Embedded Signup)** CTA, human-friendly connection status card, `"Add payment method in WhatsApp Manager"`, and `"Manage Templates"` checklist.
- In `src/components/auth/signup-wizard.tsx` (Step 2, line 329):
  - Render a streamlined `<EmbeddedWhatsAppConnect />` card instead of the full `<WhatsAppConfig />` component.

### 2.3 Build Dedicated Super Admin Panel (`/super-admin`)

1. **Authorization & Migration (`137_*.sql`):**
   - Introduce a `platform_admins` table (or `is_super_admin` flag managed strictly via service-role / SQL, **never** modifiable by tenant users and **never** weakening tenant `is_account_member` RLS).
   - Add server helper `requireSuperAdmin()` in `src/lib/auth/super-admin.ts` + strict middleware guard on `/super-admin` and `/api/super-admin/*`.
2. **Super Admin Capabilities:**
   - **Tenants & Billing Ops:** Search workspaces, inspect `subscription_status`, `plan_tier`, `seat_limit`, `current_period_end`, and manually grant trials/overrides.
   - **WhatsApp Ops & Manual Provisioning:** Move the manual `whatsapp_config` editor (`phone_number_id`, `waba_id`, `access_token`, `verify_token`, `pin`), `verify-registration` diagnostic probe, and `mirror_inbound_media` flag here for onboarding support engineers.
   - **Platform AI & Token Usage Dashboard:** Aggregate `ai_usage_log` spend/tokens across tenants, set per-tenant monthly AI caps, and manage platform default provider/model overrides.
   - **Webhook & Cron Health:** View recent failed cron jobs (`social_posts` failures, `automation_logs` errors, `whatsapp_config` health) and `INBOUND_EMAIL_DOMAIN` config status.

### 2.4 Gate Developer API Keys & Handle `mcp-server/`

- **API Keys (`src/components/settings/api-keys-settings.tsx`):** Gate behind `pro` plan tier (or move under a dedicated `"Developer / API"` section hidden for Starter/Growth plans), and refine technical copy (`GET /api/v1/me`) into cleaner integration docs.
- **MCP Server (`mcp-server/`):** Either remove from the commercial distribution or rebrand (`package.json`, `server.json`, `glama.json`, `README.md`, `index.ts` version mismatch `0.1.0` vs `0.1.1`) and add `properties`, `site-visits`, and `webhooks` tools if keeping for Enterprise API customers.

**Phase 2 Definition of Done:** A new tenant can sign up, connect WhatsApp via Embedded Signup, and use AI Drafts / Auto-Reply / Social Captions immediately using platform `.env` AI keys with zero API keys or Meta developer IDs visible anywhere in tenant UI.

---

## Phase 3 (P2) — Billing Lifecycle, Plan-Tier Feature Gating & Quota Metering

_Goal: Ensure `starter`, `growth`, and `pro` plans actually enforce limits and allow smooth upgrades/downgrades._

### 3.1 Fix Stripe Webhook `seat_limit` & Plan Synchronization

- Create a central plan catalog `src/lib/billing/plans.ts` mapping `'starter' | 'growth' | 'pro'` → `seat_limit`, monthly AI call/token allowance, broadcast limits, social account limits, and feature flags (e.g. `api_access`, `flows`, `ai_auto_reply`, `social_media`).
- Update `src/app/api/billing/webhook/route.ts` on `checkout.session.completed` and `customer.subscription.updated` to update **both** `plan_tier` and `seat_limit` from `plans.ts`.

### 3.2 Enforce Trial Expiration & Plan Entitlements Server-Side

- Enforce trial end (`trialing` + `current_period_end < now()`) in `src/middleware.ts` / `getCurrentAccount()`.
- Add `requireFeature(account, feature)` / quota checks across API routes (`ai/draft`, `ai/playground`, `ai/autoreply`, `whatsapp/broadcast`, `account/api-keys`, `social/connect`, `flows`).
- Surface clear, localized upgrade prompts in UI (`billing-tab.tsx`, `invite-member-dialog.tsx`) when a tenant hits a limit.

### 3.3 Upgrade Billing UI (3-Tier Plan Picker)

- Update `src/components/settings/billing-tab.tsx` (lines 161–182) and `src/app/(auth)/billing/billing-actions.tsx` so owners can compare and switch between `Starter`, `Growth`, and `Pro` (not just a hardcoded `starter -> growth` button), and change `"Start Free Trial"` CTA copy when `status === 'canceled'`.

**Phase 3 Definition of Done:** Automated tests verify `seat_limit` updates on webhook checkout, trial expiry redirects to `/billing`, and plan-tier gates return `402`/`403` when exceeded.

---

## Phase 4 (P2) — Core Tenant UI/UX Polish, Real-Estate Flows & Bug Fixes

_Goal: Remove rough edges, developer jargon, missing links, and SaaS/e-commerce template remnants across everyday tenant workflows._

### 4.1 Layout, Navigation & Command Palette Fixes

- `src/components/layout/sidebar.tsx`: Replace raw emoji nav icons (`📊`, `👥`, `🏠`, etc., lines 94–141, 300–302) with the Lucide icons already defined on `NavItem`; remove the `"Beta"` badge on `/flows` (lines 126–131, 304–311); localize hardcoded `"Availability"` (line 450).
- `src/components/layout/header.tsx`: Add `'/social-media'` to `pageTitles` (lines 29–44); localize `"Availability"` and `"Theme"` (lines 205, 215).
- `src/components/layout/command-palette.tsx`: Add `/integrations` and `/social-media` to `navItems`; gate `nav-team` and `nav-settings` behind `canEditSettings` / admin role; update `nav-settings` subtitle (remove `"and API keys"` if gated).

### 4.2 Social Media Publishing Reliability & Polish

- `src/app/api/social/callback/route.ts` (line 336): Instead of blindly picking `pages[0]`, store/present a Page selection modal if the Meta user manages multiple Facebook Pages / IG accounts.
- `src/app/(dashboard)/social-media/social-media-client.tsx`: Rely on the server cron (`social-post-scheduler` / `/api/cron/social-posts`) rather than requiring the browser tab to stay open for scheduled posts (lines 172–246); use `crypto.timingSafeEqual` for `INTERNAL_API_SECRET` in `src/app/api/social/publish/route.ts`.
- Replace browser `confirm()` (`social-account-tile.tsx:36`) with a `@base-ui/react` confirmation dialog; migrate hardcoded English labels/toasts in `social-media-client.tsx` and `post-composer-sheet.tsx` to `next-intl`.

### 4.3 Portal Integrations & Meta Lead Ads UX

- `src/app/(dashboard)/integrations/integrations-client.tsx` (lines 158–163): Remove the developer warning telling tenants to `"Set INBOUND_EMAIL_DOMAIN and point your MX / Email Worker..."`. Gracefully disable/hide email-capture UI or show a clean `"Unavailable"` state if unconfigured.
- `src/components/integrations/portal-connect-modal.tsx`:
  - Remove `http://localhost:3000` fallback (line 95) and raw `?token=...` query-string instructions; prefer `Authorization: Bearer` header instructions for custom webhooks.
  - For `MetaLeadAds`, present 1-click OAuth connection cleanly rather than raw `/api/webhooks/meta-leads` Meta App subscription instructions.

### 4.4 Automations & Qualifier Flows (Real-Estate Verticalization + Friendly UX)

- **Replace SaaS/e-commerce templates & copy:**
  - `src/lib/automations/templates.ts` (line 93): replace `"how many seats are you looking for?"` with Real Estate qualification (budget, BHK, preferred location, timeline).
  - `src/lib/flows/templates.ts` (lines 73–289): replace `₹999/mo`, `30 days` refunds, `order number`, `work email`, and `company name` with Real Estate flows (Project Inquiry, Site Visit Booking, Brochure & Price Sheet).
  - `messages/{en,es,ko,pt}.json`: clean up `"order lookup"`, `"welcome-menu shape from the brief"`, `"Trigger the flow from a personal WhatsApp number"`, and `"your order {{2}} is confirmed"`.
- **Replace developer UI controls:**
  - `src/components/automations/automation-builder.tsx`: add the 5 Real Estate triggers already translated in `en.json` (`visit_reminder_24h`, `visit_reminder_2h`, `visit_no_show`, `sla_breach`, `stale_lead`) to `TRIGGER_OPTIONS` (lines 181–190); replace raw cron strings (`0 9 * * 1-5`) with a visual schedule/time picker; hide `send_webhook` JSON body / raw `at ${firstIssue.path}` error paths / raw UUID inputs behind advanced or friendly labels; fix mobile silent redirect on `/automations/new` and `/automations/[id]/edit`.
  - `src/components/flows/`: wire up orphaned `update_contact_field` and `assign_conversation` node types in `flow-builder.tsx`, `flow-canvas.tsx`, and `node-config-form.tsx`; hide internal `node_key`, `flow_runs.vars`, `{{vars.name}}`, `Tag UUID`, and raw JSON/engine logs behind friendly labels; replace `window.confirm` in `flows/page.tsx:187`.

### 4.5 Knowledge Base, Inbox & Full i18n Parity

- **Real `.pdf` text extraction in Knowledge Base:** `src/components/settings/ai-knowledge.tsx` (lines 107–131) advertises `.pdf` uploads but calls `FileReader.readAsText()`, indexing binary garbage. Add server-side PDF parsing on upload (`POST /api/ai/knowledge/extract` or multipart upload) and fix the hardcoded `hasEmbeddingsKey={true}` prop in `src/app/(dashboard)/agents/page.tsx:89` and hardcoded `"Indexed"` badge (`ai-knowledge.tsx:368-370`).
- **Inbox cleanup:** Hide `"Show reply IDs (advanced)"` / raw `btn_1` slug inputs from regular agents in `src/components/interactive/interactive-builder.tsx` (lines 169–177); replace `window.prompt` in `src/components/inbox/message-composer.tsx:347` with a proper dialog; adapt or replace the generic `"Company"` filter in `src/components/inbox/conversation-list.tsx` (lines 523–569) with Real Estate attributes (Source / Configuration / Budget); localize all hardcoded English strings in `src/components/inbox/contact-sidebar.tsx` (lines 413–800) and `gateReason="..."` props across pages.

**Phase 4 Definition of Done:** Zero native `confirm`/`prompt` calls, full `messages.test.ts` 4-locale parity, PDF knowledge upload verified with unit test, all automation/flow templates tailored to Real Estate.

---

## Phase 5 (P3) — Public Legal/Marketing Routes, Workspace Offboarding, Localization & Observability

_Goal: Complete commercial launch readiness (Meta App Review, compliance, ops monitoring, and multi-region SaaS UX)._

### 5.1 Public Marketing Entry & Meta App-Review Compliance Routes

- Build public landing/pricing page (or clean SaaS entry) at `/` (`src/app/page.tsx`, redirecting authenticated users to `/dashboard`).
- Expose public Next.js routes backed by `docs/meta-compliance/`:
  - `/privacy` (Privacy Policy)
  - `/terms` (Terms of Service)
  - `/data-deletion` (User Data Deletion instructions)
  - `POST /api/meta/data-deletion` (Meta signed_request callback returning confirmation URL + code).

### 5.2 Workspace Offboarding & Full Data Export

- Implement `DELETE /api/account` (`canDeleteAccount(role)` owner-only) to cancel active Stripe subscriptions, revoke/delete encrypted Meta & social tokens, and purge/soft-delete tenant data, plus a Settings → Danger Zone confirmation modal.
- Add full workspace export (contacts, conversations/messages, properties, site visits, deals) for GDPR/data portability.

### 5.3 Runtime Localization, Timezone & Workspace Branding

- Update `src/i18n/request.ts` to read a per-user / per-workspace locale preference cookie or profile setting (defaulting to `'en'`), and add a language selector (`en | es | ko | pt`) in Settings → Profile / Appearance.
- Add workspace `timezone` and `currency` (already in `accounts`) + workspace branding (`logo_url`, `rera_registration_no`, `business_address`) in `accounts.settings` so brochures, cost sheets, site-visit reminders, and weekly reports localize accurately.

### 5.4 Observability, Healthcheck, Audit Logs & CSP Enforcement

- Add `GET /api/health` (unauthenticated lightweight liveness/DB readiness check for Docker/Vercel/Hostinger monitors).
- Add a tenant-facing **Audit Log** (`audit_logs` table via new migration, RLS `admin+` read) tracking sensitive events (WhatsApp disconnect, member role changes, API key creation/revocation, bulk exports, property deletions).
- Update `next.config.ts` CSP header to whitelist `https://connect.facebook.net` (required by `fb-sdk.ts`) and promote `Content-Security-Policy-Report-Only` → `Content-Security-Policy`.
- Add an in-app **Help & Support** link/drawer in the sidebar/header so commercial customers have a direct support path instead of developer docs.
- _(If deploying multi-instance / serverless)_: Swap in-memory `src/lib/rate-limit.ts` for Redis/Upstash with graceful fallback.

**Phase 5 Definition of Done:** Live `/privacy`, `/terms`, `/data-deletion`, `/api/health`, owner workspace deletion, runtime locale switching, and enforcing CSP verified end-to-end without breaking Meta Embedded Signup.

---

## Suggested Prompt to Start Any Phase in a New Conversation Window

> _"Read `@[AGENT_MASTER_CONTEXT.md]`, `@[docs/agent/ARCHITECTURE.md]`, `@[docs/agent/SCHEMA_REFERENCE.md]`, `@[docs/agent/AGENT_GUARDRAILS.md]`, and `@[COMMERCIAL_SAAS_IMPLEMENTATION_PLAN.md]`. We are on branch `feat/commercial-saas-hardening`. Execute **Phase X** (or sub-section **X.Y**) cleanly without breaking existing functionality, and verify with `npm run typecheck && npm run lint && npm run format:check && npx vitest run src/i18n/messages.test.ts && npm run test`."_
