/**
 * Central commercial product identity and branding constants.
 *
 * All user-facing product names, default agency fallbacks, metadata
 * titles, legal contact defaults, and visual brand defaults read from
 * here (with optional `NEXT_PUBLIC_*` overrides) so white-labeling or
 * rebranding requires editing one file or environment configuration
 * rather than hunting across JSX, PDF templates, and API routes.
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

const EPHEMERAL_TUNNEL_SUFFIXES = [
  '.ngrok-free.dev',
  '.ngrok-free.app',
  '.ngrok.app',
  '.ngrok.dev',
  '.ngrok.io',
  '.trycloudflare.com',
  '.loca.lt',
];

function deriveDomainFromSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return 'propflow.app';
  try {
    const host = new URL(raw).hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      EPHEMERAL_TUNNEL_SUFFIXES.some((suffix) => host.endsWith(suffix))
    ) {
      return 'propflow.app';
    }
    return host;
  } catch {
    return 'propflow.app';
  }
}

export const APP_DOMAIN =
  process.env.NEXT_PUBLIC_APP_DOMAIN?.trim() || deriveDomainFromSiteUrl();

export const APP_SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '') ||
  `https://${APP_DOMAIN}`;

export const APP_LEGAL_ENTITY =
  process.env.NEXT_PUBLIC_LEGAL_ENTITY?.trim() || `${APP_NAME} Technologies`;

export const APP_SUPPORT_EMAIL =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || `support@${APP_DOMAIN}`;

export const APP_PRIVACY_EMAIL =
  process.env.NEXT_PUBLIC_PRIVACY_EMAIL?.trim() || `privacy@${APP_DOMAIN}`;

export const APP_LEGAL_EMAIL =
  process.env.NEXT_PUBLIC_LEGAL_EMAIL?.trim() || `legal@${APP_DOMAIN}`;

export const APP_COMPANY_ADDRESS =
  process.env.NEXT_PUBLIC_COMPANY_ADDRESS?.trim() ||
  'Bengaluru, Karnataka, India';

export const APP_SUPPORT_PHONE =
  process.env.NEXT_PUBLIC_SUPPORT_PHONE?.trim() || APP_SUPPORT_EMAIL;

export const APP_JURISDICTION =
  process.env.NEXT_PUBLIC_LEGAL_JURISDICTION?.trim() ||
  'Bengaluru, Karnataka, India';
