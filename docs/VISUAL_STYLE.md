# Visual Style Spec — PropFlow (WaCRM)

> **Stage 0 Lock:** Paste the **Prompt Spec Block** below verbatim into every visual generation prompt (Stage 2 planning, Stage 3 SVG/image generation, and Stage 4 integration) so every asset across the app shares one cohesive visual language.
>
> **Source of truth:** Tokens and defaults are grounded in [src/app/globals.css](../src/app/globals.css), [src/lib/brand.ts](../src/lib/brand.ts), and [src/lib/themes.ts](../src/lib/themes.ts).

---

## 1. Paste-Ready Prompt Spec Block

```text
Brand: PropFlow (WaCRM), a WhatsApp-first B2B Real Estate CRM for Indian property developers, brokerages, and sales teams.
Palette: Use ONLY CSS custom properties from src/app/globals.css — NEVER hardcode hex/oklch colors in SVG or CSS:
  - Accent: var(--primary), var(--primary-soft) (~10-12% tint), var(--primary-soft-2) (~18-22% tint)
  - Surfaces: var(--background), var(--card), var(--card-2), var(--muted), var(--border)
  - Ink: var(--foreground), var(--muted-foreground), or currentColor
  - Semantic (only when representing status/SLA): var(--sla-good), var(--sla-warning), var(--sla-critical)
Style: Flat vector illustration, 2px rounded strokes (stroke-linecap="round" stroke-linejoin="round", vector-effect="non-scaling-stroke" where helpful), soft rounded geometry matching --radius (0.625rem), single accent color (--primary) with subtle --primary-soft / --primary-soft-2 fills, NO multi-stop gradients (subtle flat tints only), NO text or numbers baked inside illustrations (all copy stays in next-intl JSX).
Subjects (recurring real-estate & WhatsApp CRM motifs):
  - High-rise apartment towers & residential skylines of an Indian city
  - House/villa with a location map pin, floor-plan blueprints, property keys
  - Calendar with pin (site visits), pickup car/route pin
  - WhatsApp-style chat bubbles, broadcast megaphone/signal waves, lightning/flow nodes
  - Handshake / deal-won badge, Indian Rupee (₹) symbol
People: Avoid realistic faces or detailed anatomy; use clean abstract geometric or silhouette figures if people appear at all.
Mood: Professional, warm, optimistic, high-trust B2B SaaS. Never childish, cartoonish, or cluttered.
Dark & Multi-Theme Support: Every asset MUST read clearly in BOTH light mode (data-mode="light", default) and dark mode (data-mode="dark"), AND across all 6 user-selectable accent themes (blue [default], violet, emerald, cobalt, amber, rose) via CSS vars and currentColor.
```

---

## 2. Architecture & Token Rules (WaCRM Invariants)

1. **Two-Dimensional Theming (`data-mode` × `data-theme`):**
   - **Mode (`light` default, `dark`):** Controls neutral surfaces (`--background`, `--card`, `--card-2`, `--muted`, `--border`, `--foreground`, `--muted-foreground`).
   - **Accent (`blue` default, plus `violet`, `emerald`, `cobalt`, `amber`, `rose`):** Controls `--primary`, `--primary-hover`, `--primary-soft`, `--primary-soft-2`, and `--ring`.
   - Because users can switch both Mode and Accent in **Settings → Appearance**, hardcoded colors like `#2563eb` or `#ffffff` will break on non-blue themes or dark mode.
2. **SVG First (Zero External Asset Bloat):**
   - Use inline React SVG components (respecting `aria-hidden="true"` for decorative visuals) for empty states, page banners, KPI card corner backdrops, and spot illustrations.
   - Match `lucide-react` stroke aesthetics (`strokeWidth={1.75}`–`2`, `strokeLinecap="round"`, `strokeLinejoin="round"`).
   - Keep decorative backdrops low-contrast (`text-muted-foreground/25` or `fill="var(--primary-soft)"`) so foreground text and numbers always maintain WCAG AA contrast.
3. **Raster Art (Exceptions Only):**
   - Only use raster images for large photographic/editorial slots (e.g., auth side-panel hero or property listing fallback) where vector art is not appropriate. Never bake text into raster assets.
4. **i18n & Accessibility:**
   - Zero hardcoded English text inside SVGs or JSX; all labels, titles, and captions use `next-intl` keys across `en`, `es`, `ko`, and `pt`.
   - Decorative illustrations must have `aria-hidden="true"`.

---

## 3. Recurring Motif Map by WaCRM Module

| Module / Route                                     | Primary Motif(s)                                                      | Typical Slot Types                                                                     |
| :------------------------------------------------- | :-------------------------------------------------------------------- | :------------------------------------------------------------------------------------- |
| **Dashboard** (`/dashboard`)                       | Indian city skyline, apartment towers, rising chart + ₹               | Welcome banner backdrop, KPI corner glyphs, chart empty states, overdue/tasks spot art |
| **Inbox** (`/inbox`)                               | Chat bubbles, WhatsApp-style speech tail, paper plane / template card | Empty conversation / no-selection state (never clutter active message thread)          |
| **Contacts** (`/contacts`, `/contacts/import`)     | Lead profile silhouette, phone/chat badge, CSV sheet + arrow          | Empty lead directory, import dropzone illustration                                     |
| **Properties** (`/properties`)                     | Apartment tower, floor-plan grid, RERA shield check, ₹ tag            | Empty inventory state, property card placeholder, brochure share preview               |
| **Site Visits** (`/site-visits`)                   | Calendar with map pin, route path, keys                               | Empty visits state, upcoming visit banner                                              |
| **Pipelines** (`/pipelines`)                       | Deal stages, handshake, ₹ coin/tag                                    | Empty stage/board state (keep Kanban cards crisp and uncluttered)                      |
| **Social Media** (`/social-media`)                 | 3×3 grid frame, camera/sparkle post card, calendar                    | Empty calendar/grid state, composer preview placeholder                                |
| **Team** (`/team`)                                 | Agent silhouettes, target bullseye, SLA clock                         | Unassigned pool empty state, leaderboard/target banner                                 |
| **Broadcasts** (`/broadcasts`)                     | Signal waves, template card, audience cluster                         | Empty campaign state, wizard step header                                               |
| **Automations & Flows** (`/automations`, `/flows`) | Connected nodes, branching paths, lightning trigger                   | Empty list state (keep React Flow canvas uncluttered)                                  |
| **AI Agents** (`/agents`)                          | Sparkle/bot outline, document pages, knowledge stack                  | Knowledge base dropzone, empty playground state                                        |
| **Integrations** (`/integrations`)                 | Plug/webhook node, portal building + arrow, envelope                  | Connection status header, webhook empty state                                          |
| **Auth** (`/login`, `/signup`, `/offline`)         | PropFlow skyline + chat-to-keys visual story                          | Auth side-panel / card accent, offline cloud/signal spot illustration                  |
