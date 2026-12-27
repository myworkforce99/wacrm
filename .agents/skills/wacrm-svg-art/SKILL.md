---
name: wacrm-svg-art
description: Design, preview, optimize, and implement custom SVGs, vector illustrations, and visual UI elements as Next.js 16 / React 19 / Tailwind v4 components for wacrm.
---

# wacrm Custom SVG & Vector Art Workflow

Use this skill whenever creating custom SVGs, brand marks, empty-state illustrations, real-estate diagrams, or bespoke vector UI elements in `wacrm`.

## 1. Choose the Right Tool

1. **Standard UI Icons:** Always use `lucide-react` (already in `package.json`) so stroke weights and sizing stay uniform across the app.
2. **Custom Geometric Icons, Brand Marks & Diagrams:** Author clean, minimal SVG markup directly or build from Stitch (`design-md` + `stitch::react-components`).
3. **Complex / Organic Illustrations:** Use the `image-generator` subagent (Nano Banana) to generate flat, high-contrast vector-style art on a solid background, vectorize it into clean `<path>` nodes (`vtracer` or a vectorization MCP), and optimize with `svgo`.

## 2. Visual Preview & Verification Loop

Before finalizing or committing complex SVGs:

1. **Quick Preview:** Use the `generative_ui` skill to render an interactive HTML/SVG preview in the artifact viewer—verify `viewBox` framing, light/dark contrast, and `currentColor` inheritance.
2. **Live App Check:** When integrated into a route, verify on `localhost:3000` with the `browser` subagent across desktop and mobile viewports.

## 3. Optimization with `svgo`

Clean raw or exported SVGs before wrapping them in React components:

- Always preserve `viewBox` (`removeViewBox: false`).
- Strip hardcoded `width`/`height` when sizing via Tailwind `size-*` utilities.
- Replace fixed `#000`/`#fff` fills or strokes with `currentColor` where the SVG should inherit text color.

## 4. `wacrm` Next.js 16 + Tailwind v4 Component Standards

- **Stateless `.tsx` Server Components by default:** Place custom SVG components in the relevant `src/components/<feature>/` directory (or `src/components/ui/` if shared). Accept `React.SVGProps<SVGSVGElement>` and do **not** add `'use client'` unless the SVG uses client-side animations or hooks.
- **Theme-Aware Colors (`src/app/globals.css`):** Use `currentColor` for single-tone SVGs and `wacrm` semantic CSS variables (`var(--primary)`, `var(--muted-foreground)`, `var(--card)`, `var(--border)`, `var(--status-*)`) for multi-tone art so both `dark`/light modes and accent themes work seamlessly.
- **Accessibility & i18n (`next-intl`):**
  - Decorative SVGs: set `aria-hidden="true"`.
  - Meaningful SVGs: set `role="img"` and render a `<title>` passed via props from `next-intl` translations (never hardcode user-facing strings; keep `messages/{en,es,ko,pt}.json` in parity).
  - Directional graphics: add `rtl:scale-x-[-1]` when appropriate.
