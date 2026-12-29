# Approved UI/UX Polish Implementation Plan

Refer to [FINDINGS.md](./FINDINGS.md) for the full audit baseline and route coverage.

## Approved Decisions (All 7 Recommended Options)

1. **Stat Cards:** Custom SVG illustrations only on `/dashboard` (removing redundant top-right lucide icon; `Won Deals` uses `win-rate` motif); lucide-only `MetricCard` on `/team`, `/pipelines`, `/social-media`, `/contacts`, `/site-visits`, `/properties`, `/broadcasts/[id]`.
2. **Dashboard Order:** KPI strip at top under welcome banner; compact `QuickActions` below KPIs.
3. **Top Bar & Sidebar:** Single responsive `Header` (`<h1>`), 3-column grid locking Search bar horizontally, OS-aware `Ctrl K` / `⌘K`, remove duplicate user menu from Sidebar footer, compact Sidebar height so `Help & support` fits without scroll on 1080p/`900px`, single role badge.
4. **Single `<h1>` & Titles:** One semantic `<h1>` per page (top bar on dashboard routes; entity/auth headings on standalone/detail pages); strip redundant titles from `PageHeader` / `PageBanner`; align `Leads` and `Team` across top bar & sidebar.
5. **Currency & Range Formatting:** Update `formatINR()` to `"₹1.65 Cr"` / `"₹45 L"` (with space) and `formatINRRange(0, max)` to `"Up to ₹1.2 Cr"`; update affected unit tests.
6. **Social Media Empty State:** When `accounts.length === 0 && posts.length === 0`, show one clear `Connect Account` onboarding card and hide duplicate header CTA, 5 zero cards, search, filters, 3 tabs, and 2nd empty state.
7. **Touch-Accessible Disabled Controls:** Visible inline reason text on disabled `Send Cost Sheet` and `GatedButton`, plus fixed `gateReason` copy on `/social-media`.

## Batches

- **Batch 1:** Theme `color-scheme` & scrollbars, mobile `44px` touch targets, `GatedButton` visible reason, `aria-label`s on icon-only controls.
- **Batch 2:** App shell (`Header`, `Sidebar`, `PageHeader`, `PageBanner`, `page-titles`), single `<h1>`, centered search, OS shortcut, auth/offline/join `<h1>`s.
- **Batch 3:** Unified `MetricCard`, module KPI strips, empty vs filtered-empty `"Clear filters"`, Social Media & Broadcasts empty-state consolidation.
- **Batch 4:** Dashboard KPI-first reorder, `QuickActions`, `WhatsApp Live` status styling, `"No change vs yesterday"`, `Won Deals` SVG, `formatINR`/`formatINRRange` + tests.
- **Batch 5:** `/properties` `formatConfiguration` & desktop/tablet table overflow + `[id]` i18n, `/pipelines` active ring & 375px KPIs & `(i)` targets, `/team` UnassignedPool wrap & mobile Print label, `/integrations` status/CTA hierarchy, `/contacts` & `/site-visits` `768px` table responsiveness.
