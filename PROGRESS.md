# Progress

Checked off by the agent as each `IMPLEMENTATION_PLAN.md` section merges. One line per section, PR link added on completion.

**Revised execution order (updated 2026-09-27, includes new pending tasks):**

```
D6 → (C6 + J3) → S → R → (J4 + J5 + J6) → T → U → L → O → P → Q → V → N
```

| Step | Tasks            | Why in this position                                                                                                                                                    |
| ---- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | **D6**           | Adds `lead_details.source` — unblocks source badges (C2/C4), routing rules (S3), email parser (M). Must be first.                                                       |
| 2    | **C6 + J3**      | Pure code changes — no migrations. C6 adds pipeline deal-move guard; J3 adds broadcast admin gate. No dependency on each other, can be one or two PRs.                  |
| 3    | **S**            | Lead distribution: fixes round-robin, adds agent availability (112), routing rules (113), stale-lead cron (114). Needs D6 for source-based routing.                     |
| 4    | **R**            | India localization: INR formatting, BHK/RERA fields (110), Hinglish templates (111). Needs D6 (`lead_details` to extend). Must run before O/P/Q so they inherit fields. |
| 5    | **J4 + J5 + J6** | Broadcast segment targeting (needs R2 BHK columns); RE templates (needs R RERA variables); Qualifier Flow (needs S1 round-robin fix + R's `parse-budget.ts`).           |
| 6    | **T**            | Manager Command Center: uses S's availability + stale counts + routing; adds `agent_targets` (115).                                                                     |
| 7    | **U**            | Team Onboarding: CSV import uses R2's BHK fields + budget parser; role-aware nav uses S's availability.                                                                 |
| 8    | **L**            | Billing: seat limits inform team setup (U); complex Stripe integration best isolated after core team features land.                                                     |
| 9    | **O**            | Integrations page: picks up NoBroker tile from R8.                                                                                                                      |
| 10   | **P**            | Tasks & follow-ups: S4 stale-lead cron has a `TODO(SectionP)` stub waiting for this.                                                                                    |
| 11   | **Q**            | Cost Sheet: picks up RERA/BHK/builder template placeholders from R5.                                                                                                    |
| 12   | **V**            | Reporting & exports: uses T's team dashboard data + L's subscription filter.                                                                                            |
| 13   | **N**            | Final QA gate — re-run Lighthouse + full test suite.                                                                                                                    |

- [x] Section A — Repo Reconnaissance & Environment (Completed via direct push df15010 / 751a4e4)
- [x] Section B — Design Tokens & Mobile Shell Foundation
- [x] Section C — Core Screens: Mobile-Responsive Pass (C1–C6 done)
- [x] Section D — Real Estate Data Model Extensions (D1–D6 done)
- [x] Section E — Site Visits: UI + No-Show Automation
- [x] Section F — Response SLA & Lead Ownership Visibility
- [x] Section G — Team / Manager Dashboard (basic version; T supersedes)
- [x] Section H — Properties & Lead Matching
- [x] Section I — Onboarding Wizard & Real Estate Template (individual; U adds team setup)
- [x] Section J — Automations, Flows & Broadcasts (J1–J6 done)
- [x] Section K — PWA & Native-Feel Polish
- [x] Section L — Billing & Plan Gating
- [x] Section M — Portal Lead Capture (Email Parser)
- [x] Section N — QA, Performance & Launch Readiness (re-run after every 2 new sections)
- [x] Section O — Integrations Page UI (run after R so NoBroker tile is ready)
- [x] Section P — Tasks & Follow-ups
- [x] Section Q — Cost Sheet (run after R so RERA fields available in template)
- [x] Section R — India Localization & Compliance ← **run before O/P/Q**
- [x] Section S — Lead Distribution & Team Workflows
- [x] Section T — Manager Command Center (upgrades Section G)
- [x] Section U — Business Team Onboarding (supplements Section I)
- [x] Section V — Reporting & Exports
- [x] Section D6 — Lead source column (105_lead_source.sql)

## Second Audit Fixes (FIX_PLAN_2.md)

- [x] FIX 1: P0: Billing Webhook subscription removed
- [x] FIX 2: P1: CRON_SECRET Missing
- [x] FIX 3: P1: Inbound Email Parser Does Not Write lead_details.source
- [x] FIX 4: QUALITY-01: Stale-leads Cron Deal Stage Filter Silently Fails
- [x] FIX 5: QUALITY-02: Bulk Contacts Route close and tag Actions Missing
- [x] FIX 6: MISSING-03: Hinglish Language Selection in Automation Engine (R6)
- [x] FIX 7: MISSING-01: EMI Calculator Component (R7)
- [x] FIX 8: MISSING-02: Brokerage Badge on Deal Cards (R7)
- [x] FIX 9: MISSING-04: Print Report on Team Dashboard (V3)
- [x] FIX 10: QUALITY-03: Replace window.location.href with router.push() for Internal Routes (Skipped as N/A)
- [x] FIX 11: QUALITY-04: Onboarding Checklist Persist Dismiss to DB
- [x] FIX 12: MISSING-05: Update IMPLEMENTATION_PLAN.md Migration References

## Pipeline Deal Lifecycle Improvements (migration 129)

- [x] **Schema (129):** Added `lost_reasons` lookup table (account-scoped, 8 seeded defaults, RLS agent/admin gated). Added `closed_at`, `lost_reason_id`, `lost_note`, `lost_from_stage_id`, `won_value`, `reopened_count`, `last_activity_at`, `re_engage_on` to `deals`. Updated `handle_new_user` to rename final stage from `'Closed'` → `'Booking / Token Paid'`.
- [x] **API:** Rewrote `PATCH /api/deals/[id]` to enforce lifecycle semantics server-side: frozen `closed_at`, `lost_from_stage_id` snapshot at loss time, `reopened_count` increment on reopen, stage-move guard for closed deals, `last_activity_at` bumped on every update.
- [x] **LostReasonModal:** New component intercepts "Mark as Lost" and forces reason selection from the account's lookup list. Captures optional note and re-engage date.
- [x] **DealForm:** Separate Won/Lost buttons, undo-action toasts (6 s), status banner for closed deals showing loss reason, standalone Reopen button for closed deals.
- [x] **Pipelines page:** Filter pill tabs (Open / Won / Lost / All), board only shows open deals, Won/Lost/All use a compact list view with reason badge. Analytics use `closed_at` for accurate monthly counts.
- [x] **Types:** Extended `Deal` with all 8 new lifecycle fields; added `LostReason` interface.
- [x] **i18n:** Added filter tab keys, lost modal keys, undo key, status banner keys, empty state messages.

## WhatsApp Embedded Signup & Meta Alignment (migration 135)

- [x] **Central Constants:** Unified Meta Graph API versions to `v21.0` via `src/lib/meta/constants.ts` across WhatsApp, Social login, templates, and webhook handlers.
- [x] **Schema (135):** Added `onboarding_method`, `business_id`, `webhook_subscribed_at`, `embedded_signup_completed_at`, and `pin_enc` to `whatsapp_config`. Updated `verify-schema.sql` and `SCHEMA_REFERENCE.md`.
- [x] **API Route (`POST /api/whatsapp/embedded-signup`):** Implemented code exchange, WABA subscription, PIN registration (AES-256-GCM encrypted), credentials saving, cross-account collision prevention, and test connection check. Fully unit tested.
- [x] **UI (`Settings > WhatsApp`):** Implemented FB SDK singleton loader (`fb-sdk.ts`), `Connect WhatsApp` button with `FB.login` configuration, post-signup payment setup prompt, and collapsible Base UI `<Accordion>` for manual credentials fallback. Added 4-locale i18n strings and component unit tests.
- [x] **Webhooks:** Added safe handling for `account_update` and non-messaging events (200 OK + clean logging).
- [x] **Social Login:** Added support for `NEXT_PUBLIC_META_SOCIAL_CONFIG_ID` alongside existing scope fallback.

## Commercial SaaS Hardening (`COMMERCIAL_SAAS_IMPLEMENTATION_PLAN.md`)

- [x] **Phase 0:** Security, multi-tenancy, and production bug fixes (commit `440f8db`, migration `137_phase0_security_and_tenancy.sql`).
- [x] **Phase 1:** Complete removal and rebranding of template/demo artifacts (commit `d9a3909`, `src/lib/brand.ts`).
- [x] **Phase 2:** Platform-managed AI (`.env` + `platform_settings`, quota checks, all-surface usage logging), Embedded-only tenant WhatsApp onboarding (`EmbeddedWhatsAppConnect`), dedicated `/super-admin` console (migration `138_phase2_platform_ai_and_super_admin.sql`), Pro-plan API key gating, and `mcp-server/` rebrand & real estate tools.
- [x] **Phase 3:** Billing lifecycle, plan-tier gating, Stripe webhook `seat_limit` sync, trial expiry enforcement, and 3-tier billing picker UI (commit `10fe442`).
- [x] **Phase 4:** Core tenant UI/UX polish, navigation/command palette fixes, multi-page social selector, real-estate automation/flow verticalization, and PDF knowledge extraction (commit `c9423ec`).
- [x] **Phase 5:** Public landing & pricing page (`/`), Meta compliance legal routes (`/privacy`, `/terms`, `/data-deletion`, `POST /api/meta/data-deletion`), owner workspace offboarding (`DELETE /api/account`) & GDPR export (`GET /api/account/export`), runtime locale switching (`NEXT_LOCALE` + `POST /api/account/locale`), workspace branding/timezone/currency, `GET /api/health`, `audit_logs` (migration `139_phase5_audit_logs_and_data_deletion.sql`), Help & Support dialog, and enforced `Content-Security-Policy`.

## Real Estate Workflow Suite (`feat/re-workflow-suite`, migrations 151–154)

- [x] **Phase 1 — Schema & Guardrails (`706d871`):** Migrations `151`–`154`, updated entity types & Zod schemas, RBAC (`canManageChannelPartners`), public rate-limit buckets, starter template seeds, updated `verify-schema.sql`, `verify-rls-isolation.sql`, and `SCHEMA_REFERENCE.md`.
- [x] **Phase 2 — Tracked Property Showcase (`/p/[token]`) & Hoarding QR (`bda8da9`):** Added `qrcode` raster/SVG poster generator (`PropertyQrDialog`), unguessable `property_share_links` API, zero-PII public property microsite (`/p/[token]`) with 15-min debounced view beacon alerts + WhatsApp CTA, and broadcast segment query prefill (`lead_segment`).
- [x] **Phase 3 — AI Auto-Fill, Live Inventory Grounding & Voice Transcription (`bf28be5`):** Added structured Gemini/OpenAI lead extraction (`/api/ai/extract-lead`), cached live inventory grounding in AI drafts/auto-replies, on-demand + auto-reply audio note transcription (`/api/ai/transcribe`), and inline message transcript display.
- [x] **Phase 4 — Visit Outcome Loop, CTWA Attribution, 24h Rescue & 5s Post-Call Log (`f386c30`):** Added Meta CTWA referral attribution + interactive `CONFIRM`/`RESCHEDULE` reply hooks, cron Maps directions + post-visit outcome nudge + `re_engage_on` due tasks/alerts, `VisitOutcomeModal` + `ScheduleVisitSheet` agent sync, `tel:` returning 5s `PostCallQuickLogMount`, `<3h` expiring window filter/badge, and template slot prefill.
- [x] **Phase 5 — Lightweight Inventory, Token/Commission Tracking & Channel Partner Portal (`/cp/[slug]`):** Added property availability/units/commission/Maps fields & filter, deal token & commission tracking with pipeline/dashboard rollups, zero-PII public `/cp/[slug]` sub-broker portal with duplicate protection, admin Settings > Channel Partners tab, workspace export additions, and full verification.
