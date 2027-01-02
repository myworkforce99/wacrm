# Architecture Reference

This document describes the codebase **as it actually exists**, verified
by direct inspection of the repo — not inferred from the framework name.
It is the ground truth `IMPLEMENTATION_PLAN.md` should be checked
against; where the plan's assumptions differ from this document, this
document wins.

Regenerate the relevant section here if a task in the implementation
plan changes something described below (new route group, new lib
module, new design token) — keep this file honest as the codebase
grows.

---

## 1. Stack (exact versions, from `package.json`)

| Layer               | Choice                                                                                                                                                               |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework           | Next.js 16.3.5, App Router, Turbopack dev server                                                                                                                     |
| UI runtime          | React 19.2.4                                                                                                                                                         |
| Language            | TypeScript ^6, `tsc --noEmit` for typecheck                                                                                                                          |
| Styling             | Tailwind CSS v4 (`@tailwindcss/postcss`)                                                                                                                             |
| Component kit       | shadcn (`style: "base-nova"`) on top of **`@base-ui/react`** — not Radix. Check an existing `components/ui/*.tsx` file before assuming Radix APIs.                   |
| Icons               | `lucide-react`                                                                                                                                                       |
| DB / Auth / Storage | Supabase (`@supabase/ssr`, `@supabase/supabase-js`)                                                                                                                  |
| Drag & drop         | `@dnd-kit/core` + `@dnd-kit/sortable` (used by the pipeline kanban board)                                                                                            |
| Flow builder canvas | `@xyflow/react` + `@dagrejs/dagre` for auto-layout                                                                                                                   |
| i18n                | `next-intl` — see §5, strict 2-locale parity required (`en`, `hi`)                                                                                                   |
| Charts              | `recharts`, plus a local `components/tremor/*` chart wrapper set                                                                                                     |
| Forms/validation    | Native controlled state / `react-hook-form` / `zod`, plus `date-fns`, `xlsx`, `@react-pdf/renderer`, `libphonenumber-js`, `web-push`, `@sentry/nextjs`, and `stripe` |
| Toasts              | `sonner`, wrapped by `components/themed-toaster.tsx`                                                                                                                 |
| Tests               | `vitest` (`npm run test`, `npm run test:watch`) — 230 test files, 1,683 tests                                                                                        |

**Node:** `>=20.0.0`. **Package manager:** npm (`packageManager: npm@10.9.9` — do not switch to pnpm/yarn).

### Scripts (from `package.json` / `CONTRIBUTING.md`) — the only commands to trust

```
npm run dev           # Turbopack dev server, port 3000
npm run build         # production build (also runs Next's own typecheck)
npm run typecheck     # tsc --noEmit, fast TS-only pass
npm run lint          # ESLint
npm run format        # Prettier --write
npm run format:check  # Prettier check-only (CI)
npm run test          # vitest run
npm run test:watch    # vitest watch
npm run i18n:sync     # synchronize missing keys across all locales (`en`, `hi`)
```

Run `typecheck`, `lint`, `format:check`, and `test` before considering any task done — this matches what CI actually runs.

---

## 2. Directory map (verified, `src/`)

```
src/
  app/
    (auth)/                     # billing, forgot-password, login, reset-password, signup — route group, shared layout.tsx
    auth/callback/              # Supabase PKCE auth code exchange route
    (dashboard)/                # authenticated dashboard views — route group, shared layout.tsx + dashboard-shell.tsx + loading.tsx + not-found.tsx
      dashboard/page.tsx        # Overview analytics, Lead Source ROI, recent leads, today's visits/tasks
      contacts/                 # Leads directory (table, mobile cards, filters, bulk reassign) + import/
      inbox/page.tsx            # WhatsApp shared chat workspace (Mine, Unassigned, All)
      pipelines/page.tsx        # Deals Kanban & table view, loss tracking modal
      properties/               # Inventory listings, [id]/ detail, RERA compliance, media/brochure share
      site-visits/page.tsx      # Scheduled field visits, pickup logistics, status tracking
      social-media/page.tsx     # Multi-channel marketing (table, monthly calendar, 3x3 grid, composer)
      team/page.tsx             # Manager Command Center, targets, agent availability, unassigned pool
      automations/              # Trigger-action rules (list, new, [id]/edit, [id]/logs) — hidden from agent role
      flows/                    # Visual qualifier flow builder (list, [id], [id]/runs) — hidden from agent role
      broadcasts/               # Template broadcast campaign wizard (list, new, [id]) — hidden from agent role
      integrations/page.tsx     # Portal & social lead integrations (admin+ SSR gated)
      agents/page.tsx           # AI playground, knowledge base dropzone, prompt editor — hidden from agent role
      notifications/page.tsx    # Notification center
      settings/page.tsx         # Account settings (Workspace, WhatsApp, Team, API keys, Deals, Billing, Audit logs, Appearance)
    super-admin/                # Platform Super Admin Console (analytics, tenants, plans & trials, WA/AI ops, queues, health, support, governance)
    join/[token]/page.tsx       # invite-acceptance flow, own layout.tsx
    p/[token]/page.tsx          # public zero-PII property showcase microsite (no-referrer, noindex)
    cp/[slug]/page.tsx          # public zero-PII channel partner lead protection portal (no-referrer, noindex)
    offline/page.tsx            # PWA offline fallback screen
    privacy/ / terms/ / data-deletion/ # Public compliance pages
    api/
      account/…                 # account, members, invitations, availability, routing rules, targets, demo-seed, portal-connections, channel-partners, api-keys, audit-logs, export, locale
      ai/…                      # autoreply, config, draft, extract-lead, transcribe, knowledge, playground, usage, test
      auth/super-admin/…        # Super admin session verification
      automations/…             # execution triggers and logs
      billing/…                 # checkout, portal, sync, webhook (Stripe)
      cron/…                    # scheduled cron triggers (site-visits, social-posts, stale-leads, weekly-report)
      dashboard/pipeline-funnel/ # Team/dashboard pipeline funnel metrics
      flows/…                   # visual builder execution
      health/…                  # healthcheck probe
      meta/…                    # Meta signed data-deletion webhook
      public/…                  # public beacons/portals (`property-share/[token]/beacon`, `cp/[slug]/register`)
      platform/…                # cached public status & plan catalog (`/api/platform/status`, `/api/platform/plans`)
      super-admin/…             # operator APIs: analytics, tenants, billing-config, platform-settings, platform-config, admins, queues, crons, audit-logs
      contacts/[id]/tags/…      # contact tag actions
      deals/…                   # deal lifecycle updates and moves
      portal/…                  # inbound portal webhooks (POST/GET JSON & form-urlencoded)
      properties/…              # property CRUD & share-links endpoints
      site-visits/[id]/outcome/ # post-visit structured feedback & stage advancement
      site-visits/…             # site visit scheduling and logistics endpoints
      social/…                  # Meta OAuth connect (instagram, facebook, lead_ads), callback, disconnect, post publish, draft
      tags/…                    # account tag CRUD
      tasks/…                   # agent tasks management
      invitations/[token]/…     # invitation token verification and redemption
      quick-replies/…           # canned response endpoints
      webhooks/…                # inbound-email parser webhook and native Meta Lead Ads (meta-leads) webhook
      whatsapp/…                # config, webhook, send, broadcast (incl. [id] DELETE & resume), media, templates (submit/sync/seed-starters), react, embedded-signup
      v1/…                      # the PUBLIC REST API (scoped strictly by account_id via API key) — see §4
    layout.tsx / page.tsx / icon.tsx / globals.css
  components/
    ui/            # shadcn primitives on @base-ui/react — button, card, dialog, input, select, tabs, sheet, etc.
    layout/        # sidebar.tsx, header.tsx, mode-toggle.tsx, account-access-alert.tsx, bottom-nav.tsx
    dashboard/     # metric-card, activity-feed, pipeline-donut, response-time-chart, skeleton, empty-state
    inbox/          # message-bubble, message-composer, message-thread, conversation-list, template-picker, …
    pipelines/      # pipeline-board, deal-card, deal-form, lost-reason-modal, pipeline-analytics
    properties/     # property-form-modal, property-share-modal, property-delete-dialog, emi-calculator
    site-visits/    # schedule-visit-sheet, visit cards, calendar view
    social/         # post-composer-sheet, post-calendar, post-grid-view, post-history-table, post-preview-dialog, property-attach-picker, template-picker, post-delete-dialog
    team/           # agent-card, agent-table, unassigned-pool, pipeline-funnel, set-target-modal
    super-admin/    # overview analytics, tenants, plans-billing, whatsapp ops, ai ops, queues, platform setup, health, support, governance
    flows/          # flow-builder, flow-canvas (React Flow), flow-editor-state, node-config-form
    automations/    # automation-builder.tsx
    contacts/       # contact-detail-view, contact-form, bulk-reassign-modal, custom-fields-manager, import-modal
    broadcasts/     # step1..step4 wizard components
    settings/       # one file per settings sub-panel (whatsapp-config, ai-config, billing-tab, members-tab, …)
    interactive/    # WhatsApp interactive-message builder/preview
    presence/       # presence-dot, presence-heartbeat
    tremor/         # local chart wrapper components (not the npm `tremor` package)
    auth/           # signup-wizard (email + Google OAuth)
    legal/          # legal-page-shell.tsx
    notifications/  # notification-center components
    onboarding/     # agency-launch-checklist
    providers/      # brand-provider, query-provider
    visuals/        # card-backdrop, page-banner, brand SVG art (locked to 'chat' visual set)
  hooks/            # use-auth (with Sentry.setUser), use-brand, use-realtime, use-presence, use-online-status, use-can, use-theme, use-total-unread, use-plan-catalog, use-visual-set, …
  i18n/             # next-intl request.ts + locales.ts + messages.test.ts + icu-safety.test.ts
  lib/
    supabase/       # client.ts (browser), server.ts (SSR/server components)
    account/        # account lookup & cleanup helpers
    auth/           # account.ts, api-context.ts, roles.ts, growth-tools-guard.ts, invitations.ts, super-admin.ts — see §3
    audit/          # log.ts (tenant security/compliance audit log writer)
    billing/        # plans.ts (INR defaults & formatters), catalog.ts (live plan_configs + trial loader), entitlements.ts, stripe.ts, sub-cookie.ts
    platform/       # status.ts (cached kill-switches & maintenance banner), config.ts & secrets.ts (cached runtime config + encrypted secrets)
    super-admin/    # audit.ts, scrub.ts
    workspace/      # branding.ts (Asia/Kolkata & workspace currency formatters)
    api/v1/         # shared helpers for the public API — pagination.ts, respond.ts, contacts.ts, conversations.ts, properties.ts, site-visits.ts
    api-keys/       # keys.ts (hash/format), scopes.ts, store.ts
    conversations/  # shared conversation helpers
    cron/           # cron auth & runner helpers
    currency.ts     # formatINR(), formatINRRange(), formatCurrency()
    http/           # origin.ts
    inbox/          # inbox formatting/filter helpers
    legal/          # compliance-docs.ts
    media/          # blob-cache, filename, gallery helpers
    meta/           # constants.ts (central Graph API version and endpoint constants)
    navigation/     # deep-links, page-titles, role-badge
    notifications/  # browser-notify helpers
    pdf/            # @react-pdf/renderer cost sheet & property brochure PDFs
    push/           # Web Push notification sender
    storage/        # upload-media helpers
    whatsapp/       # Meta Cloud API, send-message.ts, fb-sdk.ts, phone-input.ts, templates-provision.ts, webhook handling, templates, encryption, phone-utils, …
    integrations/   # ingest-lead.ts (unified portal, inbound-email, and Meta Lead Ads ingestion core)
    inbound-email/  # parser.ts (regex + Gemini/OpenAI/Anthropic extraction & Gmail confirmation detection)
    social/         # meta-api.ts (Graph API v21.0 + leadgen), scheduler.ts, accounts.ts, templates.ts, encryption.ts
    automations/    # engine.ts, builder-tree.ts, templates.ts, admin-client.ts
    flows/          # engine.ts, edges.ts, validate.ts, templates.ts, admin-client.ts
    ai/             # generate.ts, embeddings.ts, knowledge.ts, context.ts, providers/{anthropic,openai,gemini}.ts
    contacts/       # dedupe.ts, parse-budget.ts, parse-contact-csv.ts, tag-write.ts, tag-events.ts
    dashboard/      # queries.ts, types.ts, date-utils.ts — read this before building the Team dashboard
    webhooks/       # deliver.ts, sign.ts, ssrf.ts, endpoints.ts, events.ts
    rate-limit.ts   # in-memory limiter — see §6, this is a known scaling caveat, not a bug
    themes.ts, utils.ts
  middleware.ts     # session refresh + auth-page redirects — see §3, fragile, has an explicit bug-history comment
  types/index.ts    # the canonical TypeScript shape of every DB entity — read before writing a query
```

Almost every non-trivial `lib/` file has a substantial header comment explaining _why_, not just what. **Match this documentation style** in new files — a one-line JSDoc is not sufficient for anything touching auth, money, or tenant isolation in this codebase.

---

## 3. Auth & tenancy pattern

Two parallel authentication paths, both documented in-code:

- **Dashboard (human) auth** — Supabase cookie session, resolved server-side via `lib/auth/account.ts` (`getCurrentAccount`-style helper). Role comes from `profiles.account_role`, typed as `AccountRole` in `lib/auth/roles.ts`.
- **Public API (`/api/v1/*`) auth** — `lib/auth/api-context.ts`'s `requireApiKey(request, scope)`. No Supabase session exists for an API caller; the key lookup itself establishes `accountId`, and **every downstream query must explicitly filter by that `accountId`** — RLS doesn't help here because the query runs on a service-role client. Read the full header comment in that file before writing any new `/api/v1` route; it explains this discipline directly.

**Roles**: `"owner" | "admin" | "agent" | "viewer"`, ranked in that order (`roleRank` in `lib/auth/roles.ts`). Never compare role strings directly anywhere — always call the existing predicates:

- `canManageMembers`: Admin/Owner only (invites, role changes, member removal).
- `canEditSettings`: Admin/Owner only (WABA configuration, templates, pipelines).
- `canSendMessages`: Agent, Admin, Owner (Viewers are read-only).
- `canViewOnly`: True for Viewer only (useful for read-only banners and tooltips).
- `canDeleteAccount` / `canTransferOwnership`: Owner only.
- `canMoveDeal`: Agents can only move their own deals; Admins/Owners can move any deal.
- `canCreateBroadcast`: Admin/Owner only.
- `canManageChannelPartners`: Admin/Owner only (channel partner registry & `/cp/[slug]` portal configuration).
- `canManageSocialPosts`: Agent, Admin, Owner (create draft posts, edit saved drafts).
- `canPublishSocialPost`: Admin, Owner only (live publish, approve agent drafts, schedule future posts).
- `canConnectSocialAccount`: Admin, Owner only (connect/disconnect Instagram and Facebook accounts).
- `canManageLead`: Agents can only manage/reply to leads assigned to themselves; Admins/Owners can manage all leads.
- `canClaimLead`: Agents and Admins can claim unassigned leads.
- `canReassignLead`: Admin/Owner only.
- `canReleaseLead`: Agents can release their own lead back to the unassigned pool; Admins can release any lead.
- `canManageBilling`: Owner only (Stripe checkout, customer portal, subscription sync).
- `canAccessGrowthTools`: Owner, Admin, Viewer (`role !== 'agent'`; hides Broadcasts, Automations, Flows, and AI Agents from `agent` while preserving read-only audit access for `viewer`).

**Observability (`@sentry/nextjs`)**: Client initialization lives in `src/instrumentation-client.ts` (server/edge in `instrumentation.ts`), and `hooks/use-auth.tsx` sets opaque `Sentry.setUser({ id: user.id })` on auth resolution and clears it on sign-out.

**`middleware.ts`** handles session refresh and auth-page redirects. It carries an explicit comment about a prior production bug (#288: refreshed cookies not propagating on redirect responses, causing wedged sessions after idling) and the fix pattern (`withRefreshedCookies`). Any new redirect branch added to this file must go through that same helper — copy the pattern, don't bypass it.

---

## 4. Public API (`/api/v1`) pattern

Every `/api/v1/*` route follows the same shape (see `app/api/v1/contacts/route.ts` for the reference example):

```ts
try {
  const ctx = await requireApiKey(request, "contacts:read"); // scope string, see lib/api-keys/scopes.ts
  // ctx.supabase  — service-role client
  // ctx.accountId — scope every query by this, explicitly
  ...
} catch (err) {
  return toApiErrorResponse(err);
}
```

Shared helpers already exist for pagination (`lib/api/v1/pagination.ts`) and consistent error/response envelopes (`lib/api/v1/respond.ts`) — use them rather than hand-rolling response shapes in a new route. Public-API resources include:

- `contacts` (`contacts:read`, `contacts:write`) — `lib/api/v1/contacts.ts`
- `conversations` (`conversations:read`) — `lib/api/v1/conversations.ts`
- `messages` (`messages:read`, `messages:send`)
- `broadcasts` (`broadcasts:send`)
- `webhooks` (`webhooks:manage`)
- `properties` (`properties:read`, `properties:write`) — `lib/api/v1/properties.ts`
- `site_visits` (`site_visits:read`, `site_visits:write`) — `lib/api/v1/site-visits.ts`
- `me` (scope-free, verifies key validity and echoes account context)

---

## 5. i18n — strictly enforced 2-locale parity

`next-intl` is wired in, with message files at repo-root `messages/{en,hi}.json`. **New user-facing strings go into these files, not inline as hardcoded English**.

The test suite (`i18n/messages.test.ts` and `i18n/icu-safety.test.ts`) strictly asserts **zero-drift key parity across both locales** (`en`, `hi`) and validates ICU interpolation placeholders. If a key is added to `en.json` without a matching entry in `hi.json`, the test suite and CI fail. Never hardcode raw strings in JSX — always use `useTranslations()` / `getTranslations()`.

---

## 6. Known, intentional trade-offs (don't "fix" these without a scaling need)

- **`lib/rate-limit.ts` is in-memory, single-process.** The file's own header comment states this is a deliberate trade-off for a single-instance VPS deployment (the template's default target) and explicitly says to swap to Redis/Upstash only if horizontal scaling is introduced, keeping the same return shape. Don't silently rewrite this unless a task specifically calls for horizontal scaling.
- **Deal/Pipeline account-scoping**: Pipelines and deals are account-scoped. Deal lifecycle tracking is governed by `deals.status` (`open` | `won` | `lost`), `deals.closed_at`, and `lost_reasons` (migration 129). Anti-poaching rules (`canMoveDeal`) prevent agents from moving deals assigned to other team members.
- **`profiles.role`** (the free-form legacy column from migration 001) is dead code per its own doc-comment — never read it; use `profiles.account_role` (migration 017) instead.

---

## 7. Design tokens — reuse, don't reinvent

`src/app/globals.css` already defines a full shadcn-style CSS variable token set: `--primary`, `--secondary`, `--muted`, `--accent`, `--destructive`, `--border`, `--input`, `--ring`, `--sidebar*` (7 variables for the sidebar specifically), and `--chart-1` through `--chart-5`. **A mobile design pass should extend this existing token set with a small number of new semantic variables** (e.g. status-pill colors for the real estate pipeline stages, SLA-badge thresholds) rather than introducing a parallel token system — `components.json` confirms `cssVariables: true` and `baseColor: "neutral"` as the established convention.

---

## 8. Local setup (from `CONTRIBUTING.md`, verified against `.env.local.example`)

```bash
cp .env.local.example .env.local   # fill in Supabase + Meta creds
npm install
npm run dev
```

Required core & bootstrap env vars (from `.env.local.example`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ENCRYPTION_KEY`, `NEXT_PUBLIC_SITE_URL`, `CRON_SECRET`, `SUPER_ADMIN_EMAILS`.

Runtime branding, Meta App/Config IDs, `META_APP_SECRET`, AI keys, Stripe keys, inbound email domain/secret, VAPID keys, and host allow-lists can all be managed live from `/super-admin` (with `.env` vars acting as optional fallbacks).
