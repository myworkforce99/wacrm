/**
 * Central commercial product identity and branding constants.
 *
 * All user-facing product names, default agency fallbacks, metadata
 * titles, and visual brand defaults read from here (with optional
 * `NEXT_PUBLIC_*` overrides) so white-labeling or rebranding requires
 * editing one file or environment configuration rather than hunting
 * across JSX, PDF templates, and API routes.
 *
 * Keep this module Edge-runtime safe (no Node-only imports) because it
 * is imported by `src/app/icon.tsx` as well as client components and
 * server routes.
 */

export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME?.trim() || 'PropFlow';

export const APP_SHORT_NAME =
  process.env.NEXT_PUBLIC_APP_SHORT_NAME?.trim() || APP_NAME;

export const APP_MONOGRAM = APP_NAME.charAt(0).toUpperCase();

export const APP_DESCRIPTION =
  'WhatsApp-first Real Estate CRM for property developers, brokerages, and sales teams.';

export const APP_DEFAULT_AGENCY_NAME = `${APP_NAME} Real Estate`;

export const APP_BRAND_HEX = '#2563eb';

export const APP_BG_HEX = '#020617';
