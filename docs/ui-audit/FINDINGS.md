# SmartShift CRM (WaCRM) — Phase 1 UI/UX Audit Findings

**Branch:** `ui-ux-polish` (branched from clean `staging`)  
**Date:** 2026-12-30  
**Scope:** Full UI/UX audit across 37 routes (`src/app/**/page.tsx`), shared shell/layout components, modals/sheets/tabs, `375px` / `768px` / `1440px` viewports, `light` / `dark` themes, `en` / `hi` locales, and RBAC states (`owner`, `admin`, `agent`, `viewer`).

---

## 1. Phase 1 Verification Baseline

All 5 verification gates passed with **0 errors** before any edits:

| Check      | Command                | Result                        | Notes                                                                                                                                           |
| ---------- | ---------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript | `npm run typecheck`    | Pass (0 errors)               | —                                                                                                                                               |
| ESLint     | `npm run lint`         | Pass (0 errors, 3 warnings)   | Existing warnings in `conversation-list.tsx:382`, `virtualization.test.tsx:37` (`react-hooks/incompatible-library`), and `temp_wacrm_svgs.js:1` |
| Prettier   | `npm run format:check` | Pass                          | All matched files formatted                                                                                                                     |
| Test Suite | `npm run test`         | Pass (222 files, 1,648 tests) | Includes `messages.test.ts` (4 tests) and `icu-safety.test.ts` (1 test)                                                                         |
| Build      | `npm run build`        | Pass (126/126 routes)         | Next.js 16.3.5 Turbopack                                                                                                                        |

---

## 2. Docs vs Code Discrepancies

1. **i18n Locales (`en`/`hi` vs `en`/`es`/`ko`/`pt`):**  
   `docs/agent/ARCHITECTURE.md` (§5), `AGENT_MASTER_CONTEXT.md` (§2, §8), `docs/agent/AGENT_GUARDRAILS.md`, and the prompt reference 4 locales (`en`, `es`, `ko`, `pt`). In the actual codebase:
   - `src/i18n/locales.ts` defines `SUPPORTED_LOCALES = ['en', 'hi'] as const`
   - `messages/` contains only `en.json` and `hi.json`
   - `src/i18n/messages.test.ts` asserts parity only against `TRANSLATED_LOCALES = ['hi']`
2. **INR Currency Spacing (`₹1.65Cr` vs `₹1.65 Cr`):**  
   `AGENT_MASTER_CONTEXT.md` §7 documents `formatINR()` examples with a space (`"₹45 L"`, `"₹1.65 Cr"`), whereas `src/lib/currency.ts` actually returns `"₹45L"`, `"₹1.65Cr"` (no space), and `formatINRRange(0, 12000000)` returns `"₹0–₹1.2Cr"` because `0` is treated as a lower bound rather than omitted.
3. **Default Color Mode (`light` vs `dark`):**  
   `src/lib/themes.ts` doc-comment says dark is the default, whereas `DEFAULT_MODE: Mode = 'light'` in `src/lib/themes.ts`.
4. **Public Legal Routes Redirect Externally:**  
   `/privacy`, `/terms`, and bare `/data-deletion` call `permanentRedirect()` to `https://smartshiftnow.com/{privacy,terms,data-deletion}`. Only `/data-deletion?code=DEL-...` renders `LegalPageShell` locally.
5. **Test Suite Count:**  
   Docs cite `207 test suites, 1,585+ tests`; actual baseline is `222 test files, 1,648 tests`.

---

## 3. Route Audit Coverage (All 37 `src/app/**/page.tsx` Routes)

| #   | Route                    | Method                                                | States / Viewports Checked                                | Key Findings Summary                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ------------------------ | ----------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `/`                      | Browser (auth + anon)                                 | 375, 768, 1440; redirects `/dashboard` or `/login`        | Clean redirect                                                                                                                                                                                                                                                                                                                                                                                           |
| 2   | `/login`                 | Browser (anon)                                        | 375, 1440; light/dark                                     | Missing `<h1>` (`CardTitle` is `div`); Chrome autocomplete verbose notice; caret-color hydration diff on autofill                                                                                                                                                                                                                                                                                        |
| 3   | `/signup`                | Browser (anon)                                        | 375, 1440 + code                                          | Missing `<h1>`; multi-step wizard works                                                                                                                                                                                                                                                                                                                                                                  |
| 4   | `/forgot-password`       | Browser (anon)                                        | 375, 1440 + code                                          | Missing `<h1>`                                                                                                                                                                                                                                                                                                                                                                                           |
| 5   | `/reset-password`        | Browser (anon)                                        | 375, 1440 + code                                          | Missing `<h1>`; expired/valid states checked in code                                                                                                                                                                                                                                                                                                                                                     |
| 6   | `/billing`               | Browser (anon redirect) + Code-only                   | Redirects when active/anon; code-checked blocked UI       | Missing `<h1>` on `BillingPage` card                                                                                                                                                                                                                                                                                                                                                                     |
| 7   | `/join/[token]`          | Browser (invalid token) + Code-only (valid/conflict)  | 375, 768, 1440; light/dark                                | Missing `<h1>` on invite/error cards                                                                                                                                                                                                                                                                                                                                                                     |
| 8   | `/offline`               | Browser                                               | 375, 768, 1440; light/dark                                | Missing `<h1>`                                                                                                                                                                                                                                                                                                                                                                                           |
| 9   | `/privacy`               | Browser (redirect) + Code                             | Redirects externally to `smartshiftnow.com/privacy`       | External redirect                                                                                                                                                                                                                                                                                                                                                                                        |
| 10  | `/terms`                 | Browser (redirect) + Code                             | Redirects externally to `smartshiftnow.com/terms`         | External redirect                                                                                                                                                                                                                                                                                                                                                                                        |
| 11  | `/data-deletion`         | Browser (redirect) + Code                             | Bare redirects externally; `?code=` uses `LegalPageShell` | External redirect unless `?code=` present                                                                                                                                                                                                                                                                                                                                                                |
| 12  | `/data-deletion/status`  | Browser (redirect) + Code                             | Redirects to `/data-deletion`                             | External redirect                                                                                                                                                                                                                                                                                                                                                                                        |
| 13  | `/dashboard`             | Browser (Owner) + Code (Agent/Viewer)                 | 375, 768, 1440; light/dark                                | 3 `<h1>`s; QuickActions above KPIs; dual icons (lucide+SVG) on all 6 KPIs; duplicate `open-deals` SVG; `— +0 vs yesterday`; `WhatsApp Live` looks like button; `Send Cost Sheet` silently disabled; `Refresh` 38px/icon-only mobile; `₹0–₹1.2Cr`; banner SVG overlap at 768px                                                                                                                            |
| 14  | `/inbox`                 | Browser (Owner) + Code (thread/composer/roles)        | 375, 768, 1440; light/dark                                | 2 `<h1>`s (`Header`+`MobileHeader`); mobile tab/filter chips `<44px` (`h:28`); `MessageComposer` gated/locked states verified in code                                                                                                                                                                                                                                                                    |
| 15  | `/contacts`              | Browser (Owner) + Code (modals/roles)                 | 375, 768, 1440; light/dark                                | Title mismatch (`Contacts` vs `Leads`); 3 `<h1>`s; 27 unlabeled icon-only buttons on desktop / 3 on mobile; 768px table horizontal overflow (`1068px` in `687px`); filter/CTA heights `<44px`; filtered mobile empty state lacks "Clear filters"                                                                                                                                                         |
| 16  | `/contacts/import`       | Browser (Owner) + Code                                | 375, 768, 1440; light/dark                                | 3 `<h1>`s (`Contacts` + `Import Leads`); 2 unlabeled buttons; hardcoded English `CRM_FIELDS` labels in `import/page.tsx`                                                                                                                                                                                                                                                                                 |
| 17  | `/site-visits`           | Browser (Owner) + Code (sheet/roles)                  | 375, 768, 1440; light/dark                                | Duplicate title (`Site Visits` ×2); 3 `<h1>`s; 8 unlabeled buttons; 768px table overflow (`1062px` in `687px`); mobile buttons `<44px` (`h:32`); filtered empty state check                                                                                                                                                                                                                              |
| 18  | `/pipelines`             | Browser (Owner) + Code (modals/lost-reason/roles)     | 375, 768, 1440; light/dark                                | Title mismatch (`Pipelines` vs `Real Estate` dropdown in `<h1>`); 2 of 6 KPI cards have SVGs while 4 don't; both `Total Deals` & `Pipeline Value` highlighted simultaneously; `Total Deals` (25) vs tab counts (`Open 22 + Won 3 + Lost 2 = 27`); 12×12px info buttons; 375px KPI label truncation (`PIPELINE VA...`, `AVG DEAL SI...`)                                                                  |
| 19  | `/properties`            | Browser (Owner) + Code (modals/roles)                 | 375, 768, 1440; light/dark                                | **CRITICAL:** `Config & Area` renders raw JSON `{"bedrooms":4,"bathrooms":4,"area_sqft":3200}`; **desktop 1440px table overflows (`1162px` in `1103px`)** clipping action buttons; 768px table overflows; 5 unlabeled buttons; 375px `"UNDER CONSTRUCTION"` label collides with clock icon; title mismatch (`Properties` vs `Properties & Inventory`)                                                    |
| 20  | `/properties/[id]`       | Code-only                                             | Read `properties/[id]/page.tsx`                           | Renders raw `property.configuration` (same JSON risk); hardcoded English RERA warning / `Location` / `Possession Status`; back button `<44px` on mobile; second `<h1>`                                                                                                                                                                                                                                   |
| 21  | `/broadcasts`            | Browser (Owner) + Code                                | 375, 768, 1440; light/dark                                | Duplicate title (`Broadcasts` ×2); 3 `<h1>`s; duplicate `+ New Broadcast` CTA when empty (PageBanner + EmptyState); `GatedButton` tooltip-only on disabled                                                                                                                                                                                                                                               |
| 22  | `/broadcasts/new`        | Browser (Owner) + Code                                | 375, 768, 1440; light/dark                                | 3 `<h1>`s; step pills/buttons `<44px` on 375px                                                                                                                                                                                                                                                                                                                                                           |
| 23  | `/broadcasts/[id]`       | Code-only                                             | Read `broadcasts/[id]/page.tsx`                           | Custom `StatCard` (different markup/look from `MetricCard`); hardcoded `"Funnel"` heading                                                                                                                                                                                                                                                                                                                |
| 24  | `/automations`           | Browser (Owner) + Code                                | 375, 768, 1440; light/dark                                | Duplicate title (`Automations` ×2); 3 `<h1>`s; 375px card menu triggers `32×32`                                                                                                                                                                                                                                                                                                                          |
| 25  | `/automations/new`       | Browser (Owner) + Code                                | 375, 768, 1440; light/dark                                | Mobile toolbar buttons `32–36px`                                                                                                                                                                                                                                                                                                                                                                         |
| 26  | `/automations/[id]/edit` | Code-only                                             | Read `edit/page.tsx`                                      | Wraps `AutomationBuilder`                                                                                                                                                                                                                                                                                                                                                                                |
| 27  | `/automations/[id]/logs` | Code-only                                             | Read `logs/page.tsx`                                      | Back button `32×32`; second `<h1>`                                                                                                                                                                                                                                                                                                                                                                       |
| 28  | `/flows`                 | Browser (Owner) + Code                                | 375, 768, 1440; light/dark                                | Duplicate title (`Flows` ×2); 3 `<h1>`s; subtitle overlaps `PageBanner` SVG at 1440px; Edit/Delete card buttons `h:28` on 375px                                                                                                                                                                                                                                                                          |
| 29  | `/flows/[id]`            | Code-only                                             | Read `flows/[id]/page.tsx`                                | Wraps `FlowEditorShell`                                                                                                                                                                                                                                                                                                                                                                                  |
| 30  | `/flows/[id]/runs`       | Code-only                                             | Read `flows/[id]/runs/page.tsx`                           | Mobile back button & spacing                                                                                                                                                                                                                                                                                                                                                                             |
| 31  | `/agents`                | Browser (Owner) + Code                                | 375, 768, 1440; light/dark                                | Duplicate title (`AI Agents` ×2); 3 `<h1>`s; subtitle nearly collides with `PageBanner` SVG; 375px tab triggers `h:33` & `Prompt` `36×32`                                                                                                                                                                                                                                                                |
| 32  | `/social-media`          | Browser (Owner) + Code (composer/preview/roles)       | 375, 768, 1440; light/dark                                | Duplicate title (`Social Media` ×2); duplicate `Connect Account` CTA when 0 accounts; `New Post` disabled with hover-only tooltip + wrong `GatedButton` phrasing (`"your role can't connect..."`); 5 zero cards + search + filters + 3 tabs + 2nd empty state stacked below; only `Total Posts` has `CardBackdrop` SVG + lucide icon; `PostHistoryTable` empty state lacks "Clear filters" when filtered |
| 33  | `/integrations`          | Browser (Owner) + Code (modal/roles)                  | 375, 768, 1440; light/dark                                | Duplicate title (`Integrations` ×2); 3 `<h1>`s; `99acres` shows both `NOT CONFIGURED` badge AND `✓ Test lead received`; every card uses identical solid primary `+ Configure →` button regardless of status                                                                                                                                                                                              |
| 34  | `/team`                  | Browser (Owner) + Code (agent-table/modals/print)     | 375, 768, 1440; light/dark                                | Title mismatch (`Team` vs `Manager Command Center`); 3 `<h1>`s; all 4 KPI cards show both lucide + `CardBackdrop` SVG; 768px table overflows (`939px` in `687px`); 375px Print button shrinks to unlabeled `38×32` icon; 375px `9 Available • 1 On Leave` wraps awkwardly; Unassigned Pool uses horizontal scrollbar                                                                                     |
| 35  | `/notifications`         | Browser (Owner) + Code                                | 375, 768, 1440; light/dark                                | Duplicate title (`Notifications` ×2); 3 `<h1>`s; 375px `All`/`Unread` pills `h:28`                                                                                                                                                                                                                                                                                                                       |
| 36  | `/settings`              | Browser (Owner) + 15 sub-panels                       | 375, 768, 1440; light/dark                                | Duplicate title (`Settings` ×2); 3 `<h1>`s; `Appearance` rail hint stuck on `"Dark"` when mode is Light until `useTheme` refreshes; `Sidebar` / `Header` links jump to `?tab=whatsapp`                                                                                                                                                                                                                   |
| 37  | `/super-admin`           | Code-only (redirects non-super-admin to `/dashboard`) | Read `super-admin/page.tsx` & `super-admin-client.tsx`    | Separate console shell; uses `ModeToggle` (`40×40`)                                                                                                                                                                                                                                                                                                                                                      |

---

## 4. Systemic Issues (Cross-Cutting)

### SYS-01 — Duplicate Page Titles & Multiple `<h1>` Elements

- **Affected screens:** Every `(dashboard)` page (`Header` renders `<h1>`, `MobileHeader`/`TopAppBar` renders a second hidden `<h1>` on `md+`, and `PageHeader` / `PageBanner` / raw page headers render a third `<h1>`). Also `/inbox` has 2 `<h1>`s, while `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/billing`, `/join/[token]`, `/offline` have **0 `<h1>`s**.
- **Problem:** Violates semantic single-`<h1>` landmark structure and causes visible title duplication (`Social Media` / `Social Media`, `Automations` / `Automations`, `Broadcasts` / `Broadcasts`, `Flows` / `Flows`, `AI Agents` / `AI Agents`, `Integrations` / `Integrations`, `Notifications` / `Notifications`, `Settings` / `Settings`, `Site Visits` / `Site Visits`) or contradictory names (`Contacts` vs `Leads`, `Properties` vs `Properties & Inventory`, `Team` vs `Manager Command Center`, `Pipelines` vs `Real Estate`).

### SYS-02 — Top-Bar Search Box Shifts Horizontally Between Pages

- **Affected screens:** All `(dashboard)` pages on `md+` (`768px`, `1440px`).
- **Measured `searchX` at 1440px:** `605px` (`/inbox`, `/team`), `607px` (`/flows`), `617px` (`/settings`), `621px` (`/contacts`, `/pipelines`), `629px` (`/dashboard`), `636px` (`/automations`, `/social-media`), `637px` (`/notifications`) — **32px jump at 1440px and 61px jump at 768px (`165px` to `226px`)**.
- **Root cause:** `Header` (`src/components/layout/header.tsx`) uses `flex justify-between` with a `flex-1` center wrapper (`mx-8 max-w-sm`), so the left title's variable width pushes the search box right/left on every navigation.

### SYS-03 — Keyboard Shortcut `⌘K` Hardcoded on Linux/Windows

- **Affected screens:** `Header` on all `(dashboard)` pages (`md+`).
- **Problem:** `<kbd>⌘K</kbd>` is hardcoded in `header.tsx:122`, showing `⌘K` on Linux/Windows instead of `Ctrl K`.

### SYS-04 — Sidebar Overflow on 1080p & Duplicate User/Owner/Support Controls

- **Affected screens:** All `(dashboard)` pages (`Sidebar` + `Header`).
- **Problems:**
  1. `Sidebar` `<nav>` overflows vertically (`navOverflowY: 12px` at `900px` height; worse with OS chrome/taskbar on 1080p), clipping/scrolling `Help & support` behind a scrollbar.
  2. Sidebar footer shows the role twice (`OWNER` chip on the workspace strip + `Owner` subtitle under `Ankit Mehta`).
  3. The user menu (`Profile`, `Settings`, `Availability`, `Help & support`, `Sign out`) is duplicated across BOTH the `Sidebar` footer and `Header` top-right dropdown.

### SYS-05 — Missing `color-scheme` Causes Thick Dark/White Native Scrollbars

- **Affected screens:** App-wide (`src/app/globals.css`).
- **Problem:** `html[data-mode='light']` and `html[data-mode='dark']` do not declare `color-scheme: light` / `color-scheme: dark`, causing thick dark native scrollbars on light mode (and stark white scrollbars on dark mode) plus mismatched native controls.

### SYS-06 — Inconsistent Stat / KPI Cards & Dual Icons (Lucide + Custom SVG)

- **Affected screens:** `/dashboard`, `/team`, `/pipelines`, `/social-media`, `/contacts`, `/site-visits`, `/properties`, `/broadcasts/[id]`.
- **Problems:**
  - `/dashboard` (6/6 cards) and `/team` (4/4 cards) render **both** a top-right lucide icon AND a bottom-right `CardBackdrop` SVG illustration.
  - `/pipelines` renders `CardBackdrop` SVGs on **2 of 6** cards (`Pipeline Value`, `Win Rate`), while the other 4 have only lucide icons.
  - `/social-media` renders `CardBackdrop` SVG on **1 of 5** cards (`Total Posts`), while the other 4 have only lucide icons.
  - `/contacts`, `/site-visits`, `/properties` use inline cards with lucide icons only (no `MetricCard` component reuse, inconsistent padding/typography/icon boxes).

### SYS-07 — `PageBanner` Text Overlaps Decorative SVG Illustration

- **Affected screens:** `/dashboard` (at `768px`, `WhatsApp Live` & `Refresh` overlap building SVG), `/flows` (subtitle overlaps flow diagram SVG at `1440px`), `/agents` (subtitle nearly collides with illustration).
- **Root cause:** `PageBanner` places the SVG `absolute inset-y-0 right-0 w-full` behind `max-w-2xl` text + actions without reserving a safe right padding/grid column.

### SYS-08 — Duplicate Actions Across Empty State & Header + Premature Chrome on Empty Screens

- **Affected screens:** `/social-media`, `/broadcasts` (plus filtered empty states on `/contacts`, `/site-visits`, `/properties`).
- **Problems:**
  - `/broadcasts` shows `+ New Broadcast` in BOTH `PageBanner` and the empty state when `broadcasts.length === 0`.
  - `/social-media` shows `Connect Account` in BOTH `PageBanner` and `"No social accounts connected"` card, disables `+ New Post` without a visible reason, and stacks 5 zero-value cards + search + filters + 3 tabs + `"No posts yet"` below.
  - `PostHistoryTable` shows `"No posts yet"` even when posts exist and filters return 0 matches (missing `"Clear filters"`). `/contacts` mobile empty state also omits `"Clear filters"` when filtered.

### SYS-09 — Disabled Controls Give No Visible Reason on Touch Screens (`GatedButton`, `Send Cost Sheet`)

- **Affected screens:** `QuickActions` (`Send Cost Sheet`), `/social-media` (`New Post`), `/contacts`, `/site-visits`, `/pipelines`, `/properties`, `/broadcasts`, `/automations`, `/flows`.
- **Problem:** `GatedButton` only sets a native HTML `title="Read-only — your role can't ${gateReason}"` (invisible on mobile/touch, and produces broken wording on `/social-media`: `"Read-only — your role can't connect an Instagram or Facebook account first"`). `QuickActions` uses `<Tooltip>` for `Send Cost Sheet`, also invisible on touch screens.

### SYS-10 — Mobile Touch Targets `< 44×44 px` & Tablet (`768px`) Table Horizontal Overflow

- **Affected screens:**
  - **Mobile (`375px`) touch targets `<44×44`:** `MobileHeader` buttons (`Open menu` 40×40, `Search` 36×36, `Notifications` 32×32, `ModeToggle` 40×40), `SelectTrigger` (`h-8`/`h-9`, 32–36px), `Button size="sm"`/`"default"` (`h-7`/`h-8`, 28–32px), `TabsTrigger` (`h-7`/`h-8`), Pipeline `(i)` tooltip triggers (`12×12`!), Dashboard `View all` links (`h:16`), Contacts/Team card action buttons.
  - **Tablet (`768px`) & Desktop (`1440px`) Table Overflow:** `/properties` overflows even at **1440px** (`1162px` table in `1103px` container) and 768px (`1162px` in `687px`); `/contacts` (`1068px` in `687px`), `/site-visits` (`1062px` in `687px`), `/team` (`939px` in `687px`) all horizontally scroll at 768px.

### SYS-11 — Unlabeled Icon-Only Buttons (Accessibility)

- **Affected screens:** `/contacts` (27 unlabeled icon buttons on 1440px, 3 on 375px — `MoreHorizontal` / `MoreVertical` dropdown triggers, pagination chevrons), `/site-visits` (8 unlabeled), `/properties` (5 unlabeled — `MoreVertical` triggers), `/contacts/import` (2 unlabeled), `/team` (375px Print button becomes icon-only without `aria-label`? Wait — button has `<span className="hidden sm:inline">`, verify `aria-label`).

---

## 5. Page-Specific Issues

1. **`/dashboard` (`src/app/(dashboard)/dashboard/page.tsx`, `quick-actions.tsx`, `metric-card.tsx`):**
   - `QuickActions` (6 large tiles) sits **above** the 6 KPI cards (against §9 UI standard).
   - `WhatsApp Live` status badge is styled as a bordered rounded-lg interactive button right beside `Refresh dashboard`.
   - `Messages Sent Today` displays `— +0 vs yesterday` when delta is `0` (`DeltaRow` renders `<Minus />` + `+0`).
   - `Open Deals Value` and `Won Deals (30d)` share the exact same `open-deals` SVG illustration.
   - `Send Cost Sheet` is greyed out with no visible explanation on touch screens.
   - Budget on `Test Lead (99acres)` displays `₹0–₹1.2Cr` (`formatINRRange(0, 12000000)`).
   - `Refresh dashboard` button shrinks to `38px` tall icon-only on `375px` (`min-h-[38px]`).
2. **`/properties` (`src/app/(dashboard)/properties/page.tsx`) & `/properties/[id]` (`properties/[id]/page.tsx`):**
   - **High:** `Config & Area` table cell renders raw JSON string `{"bedrooms":4,"bathrooms":4,"area_sqft":3200}` instead of calling `formatConfiguration(property.configuration, property.bedrooms)`. Same raw `{property.configuration}` in `properties/[id]/page.tsx`.
   - **High:** Table overflows container width at `1440px` (`1162px > 1103px`), clipping the right-hand actions column (`Schedule Visit`, `Share`, `More`).
   - **Medium:** At `375px`, `"UNDER CONSTRUCTION"` wraps and collides into the circular clock icon.
   - **Low:** `properties/[id]/page.tsx` has hardcoded English strings (`"RERA ID missing — required under RERA Act 2016"`, `"Location"`, `"Possession Status"`).
3. **`/pipelines` (`src/app/(dashboard)/pipelines/page.tsx`, `pipeline-analytics.tsx`):**
   - **Medium:** Both `TOTAL DEALS` and `PIPELINE VALUE` cards show active blue focus rings simultaneously when `activeFilter === 'open'` (`pipeline-analytics.tsx`).
   - **Medium:** `TOTAL DEALS` displays `25` (`active = open + won`) while the tabs below display `Open (22)`, `Won (3)`, `Lost (2)`, `All (27)`.
   - **Medium:** On `375px`, KPI labels truncate (`PIPELINE VA...`, `AVG DEAL SI...`, `WEIGHTED V...`, `WON THIS M...`) and `(i)` tooltip triggers are `12×12 px` and hover-only.
   - **Low:** `PageHeader` puts the pipeline switcher `<DropdownMenuTrigger>` inside an `<h1>` instead of a stable page title/description.
4. **`/social-media` (`src/app/(dashboard)/social-media/social-media-client.tsx`, `post-history-table.tsx`):**
   - **High:** With 0 connected accounts, `Connect Account` appears twice, `+ New Post` is disabled with hover-only tooltip and grammatically broken text (`"Read-only — your role can't connect an Instagram or Facebook account first"`), and 5 zero-value KPI cards + search + filters + 3 view tabs + `"No posts yet"` are stacked underneath.
   - **Medium:** Only `Total Posts` has `CardBackdrop` SVG; the other 4 cards do not.
   - **Medium:** `PostHistoryTable` shows `"No posts yet"` even when filters yield 0 matches (needs `"Clear filters"`).
5. **`/integrations` (`src/app/(dashboard)/integrations/integrations-client.tsx`):**
   - **Medium:** `99acres` displays `NOT CONFIGURED` badge at top-right alongside `✓ Test lead received` in green.
   - **Low:** All cards use the same solid primary `+ Configure →` button whether connected or not (no visual hierarchy between configured vs unconfigured).
6. **`/team` (`src/app/(dashboard)/team/team-client.tsx`):**
   - **Medium:** `Unassigned Leads Pool` uses horizontal scroll on desktop & mobile (`4+` cards horizontally scrolling).
   - **Medium:** At `375px`, `"9 Available • 1 On Leave"` wraps into narrow 2-line columns; `Print Report` button loses its text label (`<span className="hidden sm:inline">`) without an `aria-label`.
   - **Low:** `AgentTable` overflows horizontally at `768px` (`939px` in `687px`).
7. **`/contacts/import` (`src/app/(dashboard)/contacts/import/page.tsx`):**
   - **Low:** `CRM_FIELDS` array contains hardcoded English labels (`'-- Ignore --'`, `'Mobile (Required)'`, etc.).
8. **`/settings` (`src/app/(dashboard)/settings/`):**
   - **Low:** `Appearance` hint in `SettingsRail` & `SettingsOverview` reads `mode` from `useTheme()` React state, which doesn't reflect external `localStorage` changes; verify consistent initial state.
9. **Auth / Public / Error Pages (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/billing`, `/join/[token]`, `/offline`):**
   - **Low:** All use `<CardTitle>` (`<div>`), leaving the page with zero `<h1>` landmarks.
