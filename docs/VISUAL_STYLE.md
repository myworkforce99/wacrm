# Visual Style Spec — PropFlow / SmartShift (WaCRM)

> **Stage 0 Lock:** Paste the **Prompt Spec Block** below verbatim into every visual generation prompt so every asset across the app shares one cohesive visual language.
>
> **Source of truth:** Tokens and defaults are grounded in [src/app/globals.css](../src/app/globals.css), [src/lib/brand.ts](../src/lib/brand.ts), and [src/lib/themes.ts](../src/lib/themes.ts).

---

## 1. Paste-Ready Prompt Spec Block

```text
Brand: SmartShift CRM (WaCRM), a WhatsApp-first B2B Real Estate CRM for Indian property developers, brokerages, and sales teams.
Palette: Use ONLY CSS custom properties from src/app/globals.css — NEVER hardcode hex/oklch colors in SVG or CSS:
  - Primary Brand: var(--primary) (Royal Blue #2563EB), var(--primary-soft) (~10-14% tint), var(--primary-soft-2) (~18-24% tint)
  - Supporting Complementary: var(--supporting) (Teal/Emerald #0D9488 light / #14B8A6 dark), var(--supporting-soft), var(--supporting-soft-2)
  - Highlight Accent: var(--accent-amber), var(--accent-amber-soft-2)
  - Surfaces: var(--background), var(--card), var(--card-2), var(--muted), var(--border)
  - Ink: var(--foreground), var(--muted-foreground), or currentColor
  - Semantic (only when representing status/SLA): var(--sla-good), var(--sla-warning), var(--sla-critical)
Style: Flat vector illustration, 1.75-2px rounded strokes (stroke-linecap="round" stroke-linejoin="round"), soft rounded geometry matching --radius (0.625rem), complementary Royal Blue + Supporting Teal + warm Amber highlights, NO multi-stop gradients (subtle flat tints only), NO text or numbers baked inside illustrations (all copy stays in next-intl JSX).
Subjects (recurring real-estate & WhatsApp CRM motifs):
  - High-rise apartment towers & residential skylines of an Indian city
  - House/villa with a location map pin, floor-plan blueprints, property keys
  - Calendar with pin (site visits), pickup car/route pin
  - WhatsApp-style chat bubbles, broadcast megaphone/signal waves, lightning/flow nodes
  - Handshake / deal-won badge, Indian Rupee (₹) symbol
People: Avoid realistic faces or detailed anatomy; use clean abstract geometric or silhouette figures if people appear at all.
Mood: Professional, warm, optimistic, high-trust B2B SaaS. Never childish, cartoonish, or cluttered.
Light & Dark Mode Support: Every asset MUST read clearly in BOTH light mode (data-mode="light", default) and dark mode (data-mode="dark") via CSS vars and currentColor.
```

---

## 2. Architecture & Token Rules (WaCRM Invariants)

1. **Unified Brand Palette × Mode (`light` / `dark`):**
   - **Mode (`light` default, `dark`):** Controls neutral surfaces (`--background`, `--card`, `--card-2`, `--muted`, `--border`, `--foreground`, `--muted-foreground`) and adjusts `--supporting` / `--accent-amber` lightness for contrast.
   - **Locked Brand Palette:** `--primary` is locked to Royal Blue (`#2563EB`) paired with `--supporting` Teal/Emerald (`#0D9488` / `#14B8A6`) and `--accent-amber` highlights. Production only exposes Light/Dark mode switching (accent picker is disabled).
   - Never hardcode hex/oklch or dark-only `text-*-300` / `text-*-400` classes without light-mode counterparts; always use semantic CSS tokens or paired `text-X-700 dark:text-X-300` utilities.
2. **SVG First (Zero External Asset Bloat):**
   - Use inline React SVG components (respecting `aria-hidden="true"` for decorative visuals or `role="img"` + localized `<title>`) for empty states, page banners, KPI card corner backdrops, and spot illustrations.
   - Match `lucide-react` stroke aesthetics (`strokeWidth={1.75}`–`2`, `strokeLinecap="round"`, `strokeLinejoin="round"`).
   - Keep decorative backdrops low-contrast (`var(--primary-soft)` / `var(--supporting-soft)`) so foreground text and numbers always maintain WCAG AA contrast.
3. **Raster Art (Exceptions Only):**
   - Only use raster images for large editorial slots (e.g., auth side-panel hero) where vector art is not appropriate. Never bake text into raster assets.
4. **i18n & Accessibility:**
   - Zero hardcoded English text inside SVGs or JSX; all labels, titles, and captions use `next-intl` keys across `en` and `hi`.
   - Decorative illustrations must have `aria-hidden="true"`.

---

## 3. Recurring Motif Map by WaCRM Module

| Module / Route                                     | Primary Motif(s)                                                      | Typical Slot Types                                                                            |
| :------------------------------------------------- | :-------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- |
| **Dashboard** (`/dashboard`)                       | Indian city skyline, apartment towers, rising chart + ₹               | Welcome banner backdrop, KPI corner glyphs, chart/widget empty states, overdue/tasks spot art |
| **Inbox** (`/inbox`)                               | Chat bubbles, WhatsApp-style speech tail, paper plane / template card | Empty conversation / no-selection state (never clutter active message thread)                 |
| **Contacts** (`/contacts`, `/contacts/import`)     | Lead profile silhouette, phone/chat badge, CSV sheet + arrow          | Empty lead directory, import dropzone illustration                                            |
| **Properties** (`/properties`)                     | Apartment tower, floor-plan grid, RERA shield check, ₹ tag            | Empty inventory state, property card placeholder                                              |
| **Site Visits** (`/site-visits`)                   | Calendar with map pin, route path, keys                               | Empty visits state, filtered results empty state                                              |
| **Pipelines** (`/pipelines`)                       | Deal stages, handshake, ₹ coin/tag                                    | Empty stage/board/table state                                                                 |
| **Social Media** (`/social-media`)                 | 3×3 grid frame, camera/sparkle post card, calendar                    | Hub banner, empty calendar/grid/accounts state                                                |
| **Team** (`/team`)                                 | Agent silhouettes, target bullseye, SLA clock                         | Empty search state, KPI card backdrops                                                        |
| **Broadcasts** (`/broadcasts`)                     | Signal waves, template card, audience cluster                         | Hub banner, empty campaign/recipients/templates state                                         |
| **Automations & Flows** (`/automations`, `/flows`) | Connected nodes, branching paths, lightning trigger                   | Hub banner, empty list/logs/runs state (keep React Flow canvas uncluttered)                   |
| **AI Agents** (`/agents`)                          | Sparkle/bot outline, document pages, knowledge stack                  | Hub banner, knowledge base empty state, empty playground state                                |
| **Integrations** (`/integrations`)                 | Plug/webhook node, portal building + arrow, envelope                  | Universal email banner                                                                        |
| **Auth / Billing / Super Admin**                   | Skyline + chat-to-keys visual story, billing gate, ops empty states   | Auth side-panel, offline/expired/invite/billing/super-admin states                            |
