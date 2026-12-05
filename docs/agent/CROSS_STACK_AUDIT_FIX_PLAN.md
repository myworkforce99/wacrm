# Cross-Stack Audit Bug-Fix Plan (`wacrm`)

> **How to use this plan in a fresh conversation:**
> Execute **one Sprint at a time** cleanly without breaking existing functionality.
> Before editing any directory, read:
>
> - [`AGENT_MASTER_CONTEXT.md`](../../AGENT_MASTER_CONTEXT.md)
> - [`docs/agent/ARCHITECTURE.md`](./ARCHITECTURE.md)
> - [`docs/agent/SCHEMA_REFERENCE.md`](./SCHEMA_REFERENCE.md)
> - [`docs/agent/AGENT_GUARDRAILS.md`](./AGENT_GUARDRAILS.md)
>
> **Verification gate after every Sprint:**
>
> ```bash
> npm run typecheck && npm run lint && npm run format:check && npx vitest run src/i18n/messages.test.ts && npm run test
> ```

---

## Baseline State & Guardrails

- **Branch:** `feat/commercial-saas-hardening`
- **Already fixed (in working tree prior to this plan):**
  - `src/middleware.ts`: preserves `?next=` when redirecting unauthenticated `/super-admin` requests to `/login`, honors safe `?next=` when signed-in users hit `/login`, and includes `hasAuthCookie && authError` passthrough on `/super-admin` with `withRefreshedCookies`.
  - `src/app/(auth)/login/page.tsx`: honors safe `?next=` destination after login and renders Super Admin console framing when `?next=/super-admin...`.
  - `src/app/api/auth/super-admin/route.ts` + `src/components/layout/header.tsx`: exposes a 1-click **Super Admin Console** link in the desktop Header account dropdown.
  - Note: Check `git status` at the start of the new session and decide with the user whether to commit those working-tree changes first before starting Sprint 1.
- **Strict Rules:**
  - Always reuse `withRefreshedCookies` on every response/redirect in `src/middleware.ts`.
  - Never import `@radix-ui/*`; use `@base-ui/react` wrappers in `src/components/ui/*`.
  - Follow the React 19 `useEffect` rule (no synchronous `setState` directly inside `useEffect`).
  - Maintain 4-locale i18n parity (`messages/en.json`, `messages/es.json`, `messages/ko.json`, `messages/pt.json`) with zero hardcoded English JSX strings.
  - Migrations `001`–`139` (plus `140` already applied) are immutable; any new SQL fix must be a new numbered migration `141_*.sql` and explicitly approved/applied.
  - Always double-check actual source files before editing; if this plan conflicts with actual code, **the code wins**.

---

## Sprint 1 — Origin/Proxy Helper, PKCE Auth Callbacks, `?next=` Redirects & Cookies

**Goal:** Eliminate `localhost:3000` / ngrok proxy breakage, broken PKCE email confirmation redirects, dropped `?next=` / `?error=` params, and `Secure` cookie traps on HTTP LAN builds.

### Tasks

1. **Shared request-origin & protocol helpers (`src/lib/http/origin.ts` + `origin.test.ts`)**
   - Extract `getRequestOrigin(request: NextRequest | Request): string` and `isHttpsRequest(request: NextRequest | Request): boolean`.
   - `getRequestOrigin` precedence:
     1. Explicit `process.env.NEXT_PUBLIC_SITE_URL` (trimmed, without trailing slash) when configured.
     2. `x-forwarded-host` + `x-forwarded-proto` (defaulting `proto` to `https` when `x-forwarded-host` looks external / non-localhost, or `request.nextUrl.protocol` otherwise; handle comma-separated multi-hop proxy headers via first value).
     3. `request.nextUrl.origin` / `new URL(request.url).origin`.
   - Never hardcode `'http://localhost:3000'` when a request object is available.
   - Adopt `getRequestOrigin` in:
     - `src/app/auth/callback/route.ts` (remove `if (isLocalEnv)` override that ignores `x-forwarded-host` during `next dev`, and fix error redirect line to `${origin}/login?error=auth_callback_failed`).
     - `src/app/api/billing/checkout/route.ts`
     - `src/app/api/billing/portal/route.ts`
     - `src/app/api/social/connect/route.ts`
     - `src/app/api/social/callback/route.ts`
     - `src/app/api/super-admin/support/users/rescue/route.ts` (`resolveSiteBaseUrl`)

2. **Fix PKCE email confirmation & invite flow (`src/components/auth/signup-wizard.tsx`)**
   - Always pass `emailRedirectTo` in `supabase.auth.signUp`:
     - Standard signup: `${window.location.origin}/auth/callback`
     - Invite signup: `${window.location.origin}/auth/callback?next=${encodeURIComponent(`/join/${encodeURIComponent(inviteToken)}`)}`
   - Verify `src/app/auth/callback/route.ts` safely preserves relative `next` paths and exchanges the `?code=` PKCE token cleanly before redirecting.

3. **Unify `?next=`, `?error=`, `?plan=`, and password rules across auth pages & middleware**
   - `src/middleware.ts`:
     - On unauthenticated `protectedPaths` redirects (lines ~164–166), clear `url.search` cleanly and set `?next=<pathname + search>` (matching the `/super-admin` branch), wrapped in `withRefreshedCookies`.
     - On prefetch `204` responses, return `withRefreshedCookies(new NextResponse(null, { status: 204 }))`.
     - When an authenticated user visits `/signup` or `/forgot-password` with a safe `?next=` param, redirect to `safeNext` instead of unconditionally `/dashboard` (preserving invite flow rules).
   - `src/app/super-admin/page.tsx`: update `UnauthorizedError` fallback `redirect('/login')` to `redirect('/login?next=%2Fsuper-admin')`.
   - `src/app/(dashboard)/dashboard-shell.tsx`: change `router.push('/login')` on session loss to preserve current path via `?next=`.
   - `src/app/(auth)/login/page.tsx`:
     - Read `searchParams.get('error')` (e.g. `auth_callback_failed`) and render an inline alert/banner (localized in all 4 locales).
     - Preserve `?invite=` / `?next=` on "Forgot password" and "Create account" links.
   - `src/app/(auth)/signup/page.tsx` & `src/components/auth/signup-wizard.tsx`:
     - Read optional `?plan=starter|growth|pro` and `?next=` query params cleanly so landing page CTAs (`/signup?plan=...`) carry context forward instead of silently dropping it.
   - `src/app/(auth)/reset-password/page.tsx`:
     - Enforce `MIN_PASSWORD = 8` (matching `src/components/settings/password-form.tsx`).
     - Validate that a recovery/user session exists on load and show a clear expired-link recovery notice with a link to `/forgot-password` (localized in all 4 locales).

4. **Cookie `secure` flag & workspace-deletion sign-out**
   - Replace `secure: process.env.NODE_ENV === 'production'` with `isHttpsRequest(request)` in:
     - `src/middleware.ts` (`wacrm_sub_check`)
     - `src/app/api/social/connect/route.ts` (`SOCIAL_OAUTH_STATE_COOKIE`)
     - `src/app/api/social/callback/route.ts` (`SOCIAL_OAUTH_PENDING_PAGES_COOKIE`)
     - `src/app/api/account/locale/route.ts` (`NEXT_LOCALE`)
   - `src/components/settings/workspace-panel.tsx`: after `DELETE /api/account` succeeds, call `await supabase.auth.signOut()` and navigate with `window.location.href = '/login'` (instead of `router.push('/login')`) so middleware never bounces a stale session back to `/dashboard`.

5. **Tests**
   - Unit tests for `getRequestOrigin` / `isHttpsRequest` (direct localhost, HTTP LAN `next start`, HTTPS ngrok `x-forwarded-host`, explicit `NEXT_PUBLIC_SITE_URL`).
   - Route tests for `src/app/auth/callback/route.ts` and updated `src/middleware.test.ts`.

---

## Sprint 2 — Billing Lockout UX, Unlinked/Super-Admin Shell Safety & Settings Role Guards

**Goal:** Eliminate server `500` crashes and redirect loops for unlinked users/Super Admins, stop trapping non-owners on `/billing`, surface Super Admin navigation cleanly across desktop/mobile, and prevent raw JSON errors on full-page social OAuth redirects.

### Tasks

1. **Protect `/integrations` and `/social-media` SSR pages from `getCurrentAccount()` throws**
   - `src/app/(dashboard)/integrations/page.tsx` & `src/app/(dashboard)/social-media/page.tsx`:
     - Wrap `await getCurrentAccount()` in `try/catch` (matching `team/page.tsx` pattern).
     - Distinguish unauthenticated (`UnauthorizedError` -> `redirect('/login?next=...')`) vs signed-in user without a workspace (`ForbiddenError`): render a friendly empty/unlinked state with links to `/super-admin` (if Super Admin) or support, never an unhandled HTTP `500`.

2. **Fix `/billing` loop, non-owner trap, Sign Out escape hatch & Stripe return race**
   - `src/app/(auth)/billing/page.tsx` & `src/app/(auth)/billing/billing-actions.tsx`:
     - Differentiate `UnauthorizedError` (`redirect('/login?next=%2Fbilling')`) from `ForbiddenError` (no workspace): if a signed-in user has no workspace, check `isSuperAdminUser`; show a clean workspace-missing card with **Open Super Admin Console** (if applicable) and **Sign Out** instead of redirecting `/login` <-> `/dashboard` in a loop.
     - Check `ctx.role === 'owner'`. For `admin`, `agent`, and `viewer`, hide checkout/portal CTAs (or replace with a clear "Only workspace owners can update billing" card + **Sign Out** button) so clicking buttons doesn't trigger `403`.
     - Add a **Sign Out** action on `/billing` for all roles.
   - Stripe return race (`/settings?tab=billing&billing=success`):
     - When a blocked workspace completes Stripe Checkout (`session_id` or `billing=success`), allow `/api/billing/sync` or a server verification / short grace check (clearing stale `wacrm_sub_check` cookie and syncing Stripe status) so the user isn't immediately bounced back to `/billing` before the webhook arrives; surface a localized confirmation toast/banner in `BillingTab`.

3. **Super Admin navigation parity & Header `user.id` check**
   - `src/components/layout/header.tsx`: trigger the `/api/auth/super-admin` check off `user?.id` (from `useAuth()`), not `profile?.id`, so `.env`/DB Super Admins without a `profiles` row still see **Super Admin Console**.
   - `src/app/(dashboard)/dashboard-shell.tsx` (`MobileHeader`) & `src/components/layout/sidebar.tsx`: fetch/pass `isSuperAdmin` once cleanly (avoiding duplicate fetches if possible via shared hook/prop) and show the **Super Admin Console** link on mobile viewports too.

4. **Role-scoped Settings UX & `BillingTab` loading guard**
   - `src/components/layout/header.tsx` & `src/components/layout/sidebar.tsx`: route `agent` and `viewer` settings links to `/settings?tab=profile` (instead of `/settings?tab=whatsapp`, which opens on "Access Restricted").
   - `src/components/settings/settings-rail.tsx` & `src/app/(dashboard)/settings/page.tsx`: respect `adminOnly` metadata (`settings-sections.ts`) in the rail for `agent`/`viewer`, and handle `accountRole === null` cleanly.
   - `src/components/settings/billing-tab.tsx`: wait for `profileLoading` before showing owner-only guard (fixes "Owner access required" flash), and always clear `loading` when `!accountId`.

5. **Fix `GET /api/social/connect` raw JSON response during browser navigation**
   - `src/app/api/social/connect/route.ts`: when invoked as a browser navigation (`Accept` includes `text/html`, or non-JSON mode), redirect failures (like `social_account_limit_reached`, `403`, missing config) back to `/social-media` or `/integrations` (based on `platform === 'lead_ads'`) with `?social_error=<code>` instead of rendering raw JSON in the browser tab.
   - Display localized toast/alert in `social-media-client.tsx` & `integrations-client.tsx` when `?social_error=` is present.

6. **4-locale i18n parity & tests**
   - Add all new strings to `en.json`, `es.json`, `ko.json`, `pt.json`.
   - Add/update tests for `/billing` role/unlinked rendering, `/integrations` / `/social-media` unlinked guard, and `/api/social/connect` redirect errors.

---

## Sprint 3 — Core CRM Cross-Stack Contracts (Tasks, Availability, Deep Links, Deals, Automations & Bulk Reassign)

**Goal:** Fix broken cross-stack ID mismatches (`profile.id` vs `user_id`), PostgREST ambiguous FK 500s, teammate 404s on workspace automations, broken deep links, and internal `toApiErrorResponse` 500s.

### Tasks

1. **`profile.id` vs `user_id` mismatches (Critical `403` & empty data bugs)**
   - `src/app/(dashboard)/dashboard/page.tsx`: use `user?.id` (from `useAuth()`) instead of `profile?.id` in `/api/tasks?due_today=true&assigned_to=...`.
   - `src/components/layout/sidebar.tsx` & `src/components/layout/header.tsx`: pass `profile.user_id` (falling back to `user?.id`) to `PATCH /api/account/members/${userId}/availability`.

2. **Fix `GET /api/deals/export` `PGRST201` 500 error & error mapping**
   - `src/app/api/deals/export/route.ts`: qualify `pipeline_stages!deals_stage_id_fkey ( name )` matching all other deal queries, and map `UnauthorizedError` / `ForbiddenError` / `AppError` properly (401/403 instead of 500).

3. **Fix workspace scoping in `automations/[id]` & `automations/[id]/duplicate`**
   - `src/app/api/automations/[id]/route.ts` (`GET`, `PATCH`, `DELETE`) & `src/app/api/automations/[id]/duplicate/route.ts` (`POST`): scope by `account_id` using `getCurrentAccount()` / `requireRole()` instead of `.eq('user_id', user.id)`, matching `/api/automations` so workspace owners/admins can manage teammate and preset automations. (Check existing `automations` tests & migration `account_id` backfill/nullability first.)

4. **Fix internal `toApiErrorResponse` 500s & bulk reassignment for unthreaded contacts**
   - Replace `toApiErrorResponse` (public v1 `ApiError` mapper) with internal `AppError` handling (`UnauthorizedError -> 401`, `ForbiddenError -> 403`, `ZodError -> 400`, etc.) in:
     - `src/app/api/contacts/bulk/route.ts`
     - `src/app/api/contacts/import/route.ts`
     - `src/app/api/account/routing-rules/route.ts`
     - `src/app/api/account/routing-rules/[id]/route.ts`
   - `src/app/api/contacts/bulk/route.ts`: inspect `contacts` / `conversations` schema in `SCHEMA_REFERENCE.md` and `api/contacts/route.ts` + `team-client.tsx` (`unassigned-pool`) before editing; ensure bulk reassignment handles contacts that do not yet have an open row in `conversations` (e.g., either updating `contacts.assigned_agent_id` if present / creating an open conversation row when appropriate, or aligning assignment source-of-truth cleanly without breaking `resolveConversation` invariants).

5. **Fix Deep Links (`/inbox`, `/contacts`, `/properties`)**
   - `src/app/(dashboard)/inbox/page.tsx`:
     - Support both `searchParams.get('contactId')` and `searchParams.get('contact')` (and standardize callers like `dashboard/page.tsx`, `contacts/page.tsx`, `site-visits/page.tsx`, `contact-detail-view.tsx` onto `?contactId=`).
     - Replace un-ordered `.maybeSingle()` on `conversations.eq('contact_id', ...)` with `.order('last_message_at', { ascending: false }).limit(1).maybeSingle()` so contacts with multiple conversations (open + closed) don't trigger `PGRST116`. If a contact has 0 conversations, show a clean empty prompt or allow starting one cleanly rather than silent failure.
   - `src/app/(dashboard)/contacts/page.tsx`:
     - Wrap with URL param hydration (`useSearchParams`) honoring `?q=`, `?tag=`, `?contactId=`, `?assigned_to=`, and `?unassigned=true` so Dashboard KPIs, Command Palette, Notifications, Tasks widget, and Team links all open pre-filtered/pre-selected.
   - `src/app/(dashboard)/properties/page.tsx`:
     - Honor `?search=` query param on initial load (used by Command Palette).

6. **Optional SQL Fix (ask before applying migration)**
   - Inspect `supabase/migrations/125_agent_scoped_tag_filter.sql` (`filter_contacts_by_tags`): if keeping/using the RPC, create `supabase/migrations/141_fix_filter_contacts_by_tags.sql` comparing `d.assigned_to` against the matching `profiles.id` (joined via `p.user_id = p_agent_user_id`) and also checking `conversations.assigned_agent_id`.

7. **Tests**
   - Unit/route tests covering `deals/export`, `automations/[id]`, `automations/[id]/duplicate`, `contacts/bulk`, `account/routing-rules`, and deep-link param parsing helpers.

---

## Sprint 4 — Super Admin Rescue, Portal Debugger, Global Kill-Switches & Subscription Enforcement

**Goal:** Fix broken Super Admin rescue/debugger endpoints and close security/reliability gaps in platform kill-switches and suspended-tenant enforcement.

### Tasks

1. **Fix `POST /api/super-admin/support/users/rescue` (`NOT NULL` & orphan `accounts` leaks)**
   - `src/app/api/super-admin/support/users/rescue/route.ts`:
     - Always coerce `fullName` to `string` (`rawName?.trim() || ''`, never `null`) and guarantee non-empty `email` fallback (`user.email ?? ''`), matching `profiles.full_name TEXT NOT NULL` and `profiles.email TEXT NOT NULL`.
     - In `create_personal_workspace`: check first if user already owns an `accounts` row or already has a `profiles.account_id`; if creating a new `accounts` row, wrap `profiles.upsert` + `account_members.upsert` in rollback cleanup (`delete` the new `accounts` row if profile creation fails so retries never hit `23505`).
     - In `attach_to_workspace`: refuse silently overwriting a user already linked to (or owner of) a workspace unless explicitly forced, and check `seat_limit` before attaching.

2. **Fix Portal & Routing-Rule Debugger (`lead_routing_rules` schema mismatch)**
   - `src/app/api/super-admin/support/portals/[accountId]/route.ts`, `src/components/super-admin/types.ts`, `src/components/super-admin/support-rescue-tab.tsx`:
     - Update query to actual columns from migration `113_lead_routing_rules.sql`: `id, account_id, priority, condition_type, condition_value, action_type, action_value, is_active, created_at`.
     - Check `rulesRes.error` and `keysRes.error` explicitly instead of swallowing errors.
     - Update `PortalDebuggerResponse` & UI rendering to show `condition_type`/`condition_value` -> `action_type`/`action_value` (with i18n if new labels are needed).

3. **Close Global Kill-Switch gaps (`broadcasts_enabled`, `social_publishing_enabled`)**
   - Enforce `isPlatformServiceEnabled('broadcasts_enabled')` (returning `503` `{ error: 'service_paused_by_operator' }`) in:
     - `src/app/api/whatsapp/broadcast/[id]/resume/route.ts`
     - `src/app/api/v1/broadcasts/route.ts`
   - Enforce `isPlatformServiceEnabled('social_publishing_enabled')` in:
     - `src/app/api/cron/social-posts/route.ts`
   - Fix `supabase/functions/social-post-scheduler/index.ts`:
     - Do **not** increment `retry_count` / mark `status = 'failed'` when `/api/social/publish` responds with `503` / `service_paused_by_operator` (defer until after publishing resumes; inspect existing post handling so `retry_count` only advances on real publish failures).
   - Reduce `Cache-Control` / stale-cache delay on `/api/platform/status` if needed so incident banner & kill-switch changes propagate rapidly across instances.

4. **Enforce `paused` / `canceled` / blocked subscriptions on tenant API & cron paths**
   - Create/use a reusable server guard (e.g. `assertAccountNotSuspended` / `requireActiveSubscription`) on high-risk tenant execution endpoints that don't yet check subscription status:
     - `src/app/api/whatsapp/send/route.ts`
     - `src/app/api/v1/*` routes (`messages`, `contacts`, etc., matching `/api/v1/broadcasts`)
     - `src/app/api/social/publish/route.ts` & `src/app/api/social/generate-caption/route.ts`
     - Tenant cron jobs (`cron/site-visits`, `cron/social-posts`, `cron/stale-leads`) — skip `paused`/`canceled` (and expired `trialing` where appropriate) workspaces so suspended accounts incur zero messaging/AI cost.
   - Evaluate tightening `wacrm_sub_check` TTL (`src/lib/billing/sub-cookie.ts`) or clearing/bypassing on `paused` checks so operator suspensions take effect promptly.

5. **Tests**
   - Expand `rescue/route.test.ts` (null `full_name` metadata, rollback on profile failure, already-linked guard).
   - Expand `portals/[accountId]/route.test.ts` (real `lead_routing_rules` columns + DB error propagation).
   - Add kill-switch tests on `broadcast/[id]/resume`, `v1/broadcasts`, `cron/social-posts`, and suspension checks on `whatsapp/send` / `social/publish`.

---

## Sprint 5 — Super Admin UI Reliability, Audit Hygiene & Query Robustness

**Goal:** Eliminate silent errors, stale drawer/dropdown state, un-debounced keystroke fetches, incomplete audit filters, and partial-failure masking in `/super-admin`.

### Tasks

1. **Mutation error handling & state consistency (`super-admin-client.tsx` & child tabs)**
   - Wrap `handleExtendTrial` in `try/catch` with error toast; disable/hide **Extend Trial +7d** in `OverviewAnalyticsTab` for `past_due`/`paused`/`canceled` workspaces so operators don't accidentally downgrade paying `past_due` billing back to `trialing`.
   - Have `handleSavePlatformSettings` return `boolean` and clear `GovernanceTab` banner drafts only when it returns `true`; validate non-empty message before activating the maintenance banner.
   - Refresh `TenantDetailDrawer` details cleanly after `handleSaveTenant`, `handleSaveWhatsApp`, `handleDeleteWhatsApp`, and `handleToggleWaMirror` (preserving open drawer with fresh data); parse `editAiLimit` safely so invalid non-numeric input shows validation error instead of becoming `NaN -> null`.
   - Surface partial `sync.errors` / `starters.failed` warnings from `sync-templates/route.ts` instead of an unconditional success toast.

2. **Decouple workspace `<Select>` options from filtered `TenantsTab` pagination + debounce filters**
   - Separate a lightweight workspace summary list (id, name, slug, status) used by cross-tab selectors & `OpsCommandPalette` from the filtered/paginated `TenantsTab` rows (`TENANTS_PAGE_SIZE = 50`).
   - Split/debounce filter `useEffect`s (`failureCodeFilter`, `supportUserQuery`, `auditActionFilter`, `auditAccountFilter`) so typing a character only triggers its specific endpoint after ~250ms rather than re-fetching 4 unrelated endpoints per keystroke.
   - Parse initial `?tab=` synchronously (or wait for tab resolution) so `/super-admin?tab=queues` doesn't fire a wasted `/api/super-admin/analytics` fetch on mount.

3. **Audit logs, PII scrubbing, error checks & WhatsApp registration integrity**
   - `src/app/api/super-admin/queues/[kind]/[id]/route.ts`: pass `targetAccountId` into `recordSuperAdminAudit` for `social_post`, `broadcast.mark_failed`, `flow_run`, `automation_pending`, and `webhook_endpoint`.
   - `src/components/super-admin/governance-tab.tsx`: add missing audit action filter options (`whatsapp.updated`, `ai.settings_updated`, `support.test_lead_injected`).
   - Check Supabase `.error` responses explicitly instead of silently falling back to `0`/`[]` in `health/route.ts`, `analytics/route.ts`, `tenants/route.ts`, `tenants/[accountId]/route.ts`, and `ai-usage/route.ts`.
   - Align `ai-usage/route.ts` quota comparison window (`monthStart` UTC vs rolling 30 days).
   - `src/lib/super-admin/scrub.ts`: extend `SENSITIVE_KEY_PATTERN` for camelCase secrets (`apiKey`, `accessToken`, `verifyToken`, `refreshToken`, `clientSecret`, `webhookSecret`, `signingSecret`, `privateKey`) and bare `token` keys.
   - `src/app/api/super-admin/admins/route.ts`: deduplicate admins appearing in both `platform_admins` and `SUPER_ADMIN_EMAILS`, and reject unconfirmed auth emails on `POST` as documented.
   - `src/app/api/super-admin/whatsapp/[accountId]/route.ts`: clear `registered_at` and set non-`connected` status when `phone_number_id` changes without providing a `pin`.
   - `src/app/api/super-admin/crons/run/route.ts`: accept `AUTOMATION_CRON_SECRET` fallback matching `verifyCronAuth()` and ensure cron errors return structured JSON + audit trail cleanly.

4. **Entry metadata & sign-out**
   - `src/app/super-admin/page.tsx`: export `metadata` with `robots: { index: false, follow: false }` and `Super Admin Console` title.
   - `src/components/super-admin/super-admin-client.tsx`: add a clean Sign Out button in the top bar (localized across all 4 locales).

5. **Tests**
   - Expand `scrub.test.ts`, `admins/route.test.ts`, `queues/[kind]/[id]/route.test.ts`, `whatsapp/[accountId]/route.test.ts`, and `crons/run/route.test.ts`.
