# Real Estate Onboarding Presets — Tracking Document

> **Purpose:** Single source of truth for every default/preset configuration automatically
> seeded into a new real estate account on signup. Updated through **migration `157_wave2_presets_and_plan_copy.sql`**.

---

## How Presets Work

Every new account is bootstrapped by the minimal `handle_new_user()` trigger (`auth.users → INSERT`), which handles OAuth name fallback, `platform_settings` trial/seat defaults, `INR` currency, `Asia/Kolkata` timezone, and `auto_round_robin_on_ingest: true`, and delegates **all** domain presets to `public.seed_re_presets_for_account(account_id, user_id)`.

```
New user signup
    └─▶ handle_new_user() trigger (156)
            ├─ accounts + profiles rows (INR, Asia/Kolkata, trial/seats, auto_round_robin_on_ingest=true)
            └─ seed_re_presets_for_account(account_id, user_id)
                    ├─ Real Estate pipeline + 5 canonical stages
                    ├─ 3 site-visit automations (with 24h fallback template, CONFIRM/RESCHEDULE, maps_url)
                    ├─ 2 inactive internal escalation recipes (sla_breach, stale_lead via notify_team)
                    ├─ Real Estate Qualifier (Auto) draft flow (first_inbound_message)
                    ├─ 25 lead/channel/persona tags (aligned with KNOWN_LEAD_SOURCES)
                    ├─ 3 custom fields (Loan Pre-approval, Decision Timeline, Alternate Contact)
                    ├─ 10 text quick replies + 3 interactive button quick replies + default cost_sheet quick reply (linked to accounts.cost_sheet_template_id)
                    └─ 8 deal lost_reasons
```

---

## Preset Registry (Migration `156`)

### A. Pipeline & Stages

Canonical constant: `CANONICAL_RE_PIPELINE_STAGES` (`src/lib/constants/real-estate.ts`).

| Stage                | Position | Colour              |
| -------------------- | -------- | ------------------- |
| New                  | 0        | `#3b82f6` (blue)    |
| Contacted            | 1        | `#8b5cf6` (violet)  |
| Site Visit           | 2        | `#ec4899` (pink)    |
| Negotiation          | 3        | `#f59e0b` (amber)   |
| Booking / Token Paid | 4        | `#10b981` (emerald) |

### B. Automations

| Automation                                  | Trigger Type         | Default State | Step / Fallback                                                                        |
| ------------------------------------------- | -------------------- | ------------- | -------------------------------------------------------------------------------------- |
| T-24h Visit Confirmation                    | `visit_reminder_24h` | Active        | `send_message` (`CONFIRM`/`RESCHEDULE` prompt) + `site_visit_reminder` 24h fallback    |
| T-2h Visit Reminder                         | `visit_reminder_2h`  | Active        | `send_message` (`maps_url` + fixed `pickup_required`) + `site_visit_reminder` fallback |
| No-show Recovery                            | `visit_no_show`      | Active        | `send_message` + `lead_welcome_followup` 24h fallback                                  |
| No WhatsApp reply in 30 min → notify admins | `sla_breach`         | Inactive      | `notify_team` (internal admins only — never messages the buyer)                        |
| Lead inactive for 48h → escalate            | `stale_lead`         | Inactive      | `notify_team` (agent + admins, `create_task: true`)                                    |

### C. Default Qualifier Flow

- **Name:** `Real Estate Qualifier (Auto)`
- **Status:** `draft`
- **Trigger:** `first_inbound_message` (Meta 24h-window compliant)
- **Steps:** Budget (`85L, 1.5 Cr` wording) → `update_contact_field` (`budget_max`) → `1BHK / 2BHK / 3BHK` buttons → `update_contact_field` (`configuration_preference`) → Location → `update_contact_field` (`location_preference`) → Closing message → `handoff`.

### D. Tags (25)

- **Priority (3):** `🔥 Hot`, `🟡 Warm`, `🔵 Cold`
- **Sources (15, aligned with `KNOWN_LEAD_SOURCES`):** `99acres`, `MagicBricks`, `Housing.com`, `NoBroker`, `JustDial`, `MetaLeadAds`, `Meta CTWA`, `Channel Partner`, `Hoarding / QR`, `Gmail`, `Walk-in`, `Referral`, `Meta Ads`, `Google Ads`, `Manual Entry`
- **Stage / Persona (7):** `Site Visit Done`, `Docs Requested`, `Loan Inquiry`, `Not Responding`, `Not Interested`, `Investor`, `NRI`

### E. Custom Fields (3 for New Signups)

| Field Name        | Type     | Options                                                                |
| ----------------- | -------- | ---------------------------------------------------------------------- |
| Loan Pre-approval | `select` | `Not Applied`, `Applied`, `Pre-approved`, `Sanctioned`, `Not Required` |
| Decision Timeline | `select` | `Immediate (0-30 days)`, `1-3 Months`, `3-6 Months`, `6+ Months`       |
| Alternate Contact | `text`   | —                                                                      |

> Existing workspaces retain any previously seeded custom fields (`Last Site Visit Date`, `Follow-up Priority`).

### F. Quick Replies & Default Cost Sheet

- **10 inbox text snippets** (safe variable resolution in `MessageComposer` substitutes `{{agent_name}}`, `{{contact_name}}`, `{{agency_name}}`, `{{rera_portal_url}}`, converting unresolved tokens into editable `[placeholder]` text).
- **3 interactive reply-button quick replies** (`⚡ Quick Requirements Poll`, `🗓️ Schedule Visit Slot`, `🏠 Property Interest Check`) added in migration `157` (all validated against Meta's 20-char button limits via `validateInteractivePayload()`).
- **1 `cost_sheet` quick reply** (`Default Cost Sheet`) automatically linked via `accounts.cost_sheet_template_id`. PDF statutory defaults (`gst_percent`, `stamp_duty_percent`, `registration_fee`, `parking_cost`, `bank_partners`) are configurable under **Settings → Cost Sheet**.
- Existing workspaces can safely backfill any missing presets anytime via **Settings → Workspace → Install Missing Default Presets** (`POST /api/account/install-presets`, admin+ only).

### G. Deal Lost Reasons (8)

`Budget mismatch`, `Bought elsewhere`, `Not responding`, `Location / property mismatch`, `Loan rejected`, `Just browsing`, `Project delayed`, `Other` (editable by admins under **Settings → Deals**).

### H. WhatsApp Template Catalogs

- **`STARTER_TEMPLATES` (`src/lib/whatsapp/templates-provision.ts`):** 9 English (`en_US`) templates (`re_engage_checkin` classified as `Marketing`; `site_visit_reminder` includes `Confirm Visit` / `Reschedule` quick-reply buttons; Wave 2 adds `site_visit_confirmed` and `booking_token_confirmation`).
- **`HINDI_STARTER_TEMPLATES`:** 9 Hindi (`hi`) companion templates mirroring every English starter, auto-included when `accounts.preferred_language IN ('hi', 'hi-en')` or `includeHindi: true`.
- **`broadcast_templates` (DB table):** 5 global blueprints normalized in migration `156` to Meta-valid `snake_case` names with real Indian `sample_values`, `footer_text`, and accurate categories.

### I. Wave 2 Workflow Accelerators & Events

- **Shared presets (`src/lib/constants/real-estate.ts`):** `PIPELINE_TEMPLATES` (4 templates), `BROADCAST_SEGMENT_PRESETS`, `ROUTING_RULE_PRESETS`, `AGENT_TARGET_PRESETS`, `VISIT_FEEDBACK_CHIPS`, `TASK_QUICK_PRESETS`, `EXTENDED_PROPERTY_AMENITIES` (19 amenities), `AI_KNOWLEDGE_STARTER_SNIPPETS` (4 opt-in editable templates), and `RERA_PORTAL_PRESETS`.
- **Social post templates (`src/lib/social/templates.ts`):** Expanded with 5 Indian RE templates (`open-house`, `just-sold`, `price-drop`, `festive-offer`, `nri-investment`), keeping the 3 caption tones.
- **Automation recipes (`src/lib/automations/templates.ts`):** 11 total recipes (Wave 2 adds `new_lead_team_alert`, `ctwa_instant_welcome`, `hot_lead_escalation`, `agent_assigned_notice`, and `brochure_keyword_reply`).
- **Outbound webhook events (`src/lib/webhooks/events.ts`):** Extended with `contact.created`, `deal.won`, `deal.lost`, `site_visit.outcome_logged`, and `cp.lead_registered`.

---

## Change Log

| Migration                             | Summary                                                                                                                                                                                                                                              |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `100_real_estate_schema.sql`          | Initial RE pipeline + stages seeded at signup                                                                                                                                                                                                        |
| `103_seed_qualification_flow.sql`     | Initial qualification flow                                                                                                                                                                                                                           |
| `114_escalation_recipes.sql`          | Added inactive `sla_breach` / `stale_lead` recipes (later dropped in `118`)                                                                                                                                                                          |
| `115_india_localization.sql`          | INR defaults, pickup fields, T-2h conditional                                                                                                                                                                                                        |
| `117_re_broadcast_templates.sql`      | Created global `broadcast_templates` table                                                                                                                                                                                                           |
| `118_re_qualifier_flow.sql`           | Updated qualifier flow (accidentally overwrote `handle_new_user()`)                                                                                                                                                                                  |
| `123_fix_handle_new_user.sql`         | Restored INR & qualifier flow                                                                                                                                                                                                                        |
| `126_re_onboarding_presets.sql`       | Added `seed_re_presets_for_account` (17 tags, 4 custom fields, 10 quick replies)                                                                                                                                                                     |
| `129_deal_lifecycle_fields.sql`       | Added `lost_reasons` (8 defaults) and renamed final stage to `Booking / Token Paid`                                                                                                                                                                  |
| `141_trial_and_plan_catalog.sql`      | Read live trial & seat defaults from `platform_settings` / `plan_configs`                                                                                                                                                                            |
| `142_india_default_formats.sql`       | Default currency `INR`, plans `₹2,499 / ₹5,999 / ₹14,999`, timezone `Asia/Kolkata`                                                                                                                                                                   |
| `147_hindi_and_oauth_signup.sql`      | Added `'hi'` locale + OAuth `name` fallback                                                                                                                                                                                                          |
| `154_re_starter_templates.sql`        | Added 2 starter rows to `broadcast_templates`                                                                                                                                                                                                        |
| `156_preset_modernization.sql`        | Unified domain presets inside `seed_re_presets_for_account`, normalized `broadcast_templates`, added `sla_breach`/`stale_lead` `notify_team` recipes + `notifications_type_check`, default cost sheet, synced tags, and `auto_round_robin_on_ingest` |
| `157_wave2_presets_and_plan_copy.sql` | Added 3 Meta-valid interactive button quick replies inside `seed_re_presets_for_account` (preserving `service_role`-only grants) and refreshed untouched legacy `plan_configs.description` rows to real-estate copy                                  |
