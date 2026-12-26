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

export const APP_NAME =
  process.env.NEXT_PUBLIC_APP_NAME?.trim() || 'SmartShift CRM';

export const APP_SHORT_NAME =
  process.env.NEXT_PUBLIC_APP_SHORT_NAME?.trim() || APP_NAME;

export const APP_MONOGRAM = APP_NAME.charAt(0).toUpperCase();

export const APP_DESCRIPTION =
  'WhatsApp-first Real Estate CRM for property developers, brokerages, and sales teams.';

export const APP_DEFAULT_AGENCY_NAME = `${APP_NAME} Real Estate`;

export const APP_BRAND_HEX = '#2563eb';

export const APP_BG_HEX = '#020617';

export const PARENT_BRAND_NAME =
  process.env.NEXT_PUBLIC_PARENT_BRAND_NAME?.trim() || 'SMARTSHIFT';

export const PARENT_DOMAIN =
  process.env.NEXT_PUBLIC_PARENT_DOMAIN?.trim() || 'smartshiftnow.com';

export const PARENT_SITE_URL =
  process.env.NEXT_PUBLIC_PARENT_SITE_URL?.trim().replace(/\/+$/, '') ||
  `https://${PARENT_DOMAIN}`;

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
  if (!raw) return 'app.smartshiftnow.com';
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
      return 'app.smartshiftnow.com';
    }
    return host;
  } catch {
    return 'app.smartshiftnow.com';
  }
}

export const APP_DOMAIN =
  process.env.NEXT_PUBLIC_APP_DOMAIN?.trim() || deriveDomainFromSiteUrl();

export const APP_SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '') ||
  `https://${APP_DOMAIN}`;

export const APP_LEGAL_ENTITY =
  process.env.NEXT_PUBLIC_LEGAL_ENTITY?.trim() || PARENT_BRAND_NAME;

export const APP_SUPPORT_EMAIL =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || `contact@${PARENT_DOMAIN}`;

export const APP_PRIVACY_EMAIL =
  process.env.NEXT_PUBLIC_PRIVACY_EMAIL?.trim() || APP_SUPPORT_EMAIL;

export const APP_LEGAL_EMAIL =
  process.env.NEXT_PUBLIC_LEGAL_EMAIL?.trim() || APP_SUPPORT_EMAIL;

export const APP_COMPANY_ADDRESS =
  process.env.NEXT_PUBLIC_COMPANY_ADDRESS?.trim() || 'Wani, Maharashtra, India';

export const APP_SUPPORT_PHONE =
  process.env.NEXT_PUBLIC_SUPPORT_PHONE?.trim() || APP_SUPPORT_EMAIL;

export const APP_JURISDICTION =
  process.env.NEXT_PUBLIC_LEGAL_JURISDICTION?.trim() || 'Maharashtra, India';

/**
 * Runtime-overridable branding shape stored in `platform_settings.branding`
 * and served via `BrandProvider` / SSR layout so white-label operators can
 * rebrand without rebuilding the Docker image.
 */
export interface BrandOverrides {
  app_name?: string | null;
  app_short_name?: string | null;
  app_domain?: string | null;
  legal_entity?: string | null;
  support_email?: string | null;
  privacy_email?: string | null;
  legal_email?: string | null;
  company_address?: string | null;
  support_phone?: string | null;
  legal_jurisdiction?: string | null;
}

export interface BrandConfig {
  appName: string;
  appShortName: string;
  appMonogram: string;
  appDescription: string;
  appDefaultAgencyName: string;
  appBrandHex: string;
  appBgHex: string;
  appDomain: string;
  appSiteUrl: string;
  parentBrandName: string;
  parentDomain: string;
  parentSiteUrl: string;
  privacyPolicyUrl: string;
  termsOfServiceUrl: string;
  dataDeletionUrl: string;
  legalEntity: string;
  supportEmail: string;
  privacyEmail: string;
  legalEmail: string;
  companyAddress: string;
  supportPhone: string;
  legalJurisdiction: string;
}

function nonEmpty(val: string | null | undefined): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed : null;
}

export function resolveBranding(
  overrides?: BrandOverrides | null
): BrandConfig {
  const appName = nonEmpty(overrides?.app_name) ?? APP_NAME;
  const appShortName =
    nonEmpty(overrides?.app_short_name) ??
    (nonEmpty(overrides?.app_name) ? appName : APP_SHORT_NAME);
  const appDomain = nonEmpty(overrides?.app_domain) ?? APP_DOMAIN;
  const hasCustomDomainOverride =
    Boolean(nonEmpty(overrides?.app_domain)) &&
    nonEmpty(overrides?.app_domain) !== APP_DOMAIN;
  const supportEmail =
    nonEmpty(overrides?.support_email) ??
    (hasCustomDomainOverride ? `support@${appDomain}` : APP_SUPPORT_EMAIL);
  const privacyEmail =
    nonEmpty(overrides?.privacy_email) ??
    (hasCustomDomainOverride ? `privacy@${appDomain}` : APP_PRIVACY_EMAIL);
  const legalEmail =
    nonEmpty(overrides?.legal_email) ??
    (hasCustomDomainOverride ? `legal@${appDomain}` : APP_LEGAL_EMAIL);
  const legalEntity =
    nonEmpty(overrides?.legal_entity) ??
    (nonEmpty(overrides?.app_name) && nonEmpty(overrides?.app_name) !== APP_NAME
      ? `${appName} Technologies`
      : APP_LEGAL_ENTITY);

  return {
    appName,
    appShortName,
    appMonogram: appName.charAt(0).toUpperCase(),
    appDescription: APP_DESCRIPTION,
    appDefaultAgencyName: `${appName} Real Estate`,
    appBrandHex: APP_BRAND_HEX,
    appBgHex: APP_BG_HEX,
    appDomain,
    appSiteUrl:
      process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '') ||
      `https://${appDomain}`,
    parentBrandName: PARENT_BRAND_NAME,
    parentDomain: PARENT_DOMAIN,
    parentSiteUrl: PARENT_SITE_URL,
    privacyPolicyUrl: `${PARENT_SITE_URL}/privacy`,
    termsOfServiceUrl: `${PARENT_SITE_URL}/terms`,
    dataDeletionUrl: `${PARENT_SITE_URL}/data-deletion`,
    legalEntity,
    supportEmail,
    privacyEmail,
    legalEmail,
    companyAddress: nonEmpty(overrides?.company_address) ?? APP_COMPANY_ADDRESS,
    supportPhone: nonEmpty(overrides?.support_phone) ?? supportEmail,
    legalJurisdiction:
      nonEmpty(overrides?.legal_jurisdiction) ?? APP_JURISDICTION,
  };
}

export const DEFAULT_BRAND_CONFIG: BrandConfig = resolveBranding();
