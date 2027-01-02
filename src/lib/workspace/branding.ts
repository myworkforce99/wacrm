// ============================================================
// Workspace Branding, Timezone & Currency Helpers
//
// Centralizes reading `accounts.settings` (`timezone`, `logo_url`,
// `rera_registration_no`, `business_address`) and formatting dates/
// prices in the workspace's configured timezone and currency for
// PDF brochures, cost sheets, site-visit reminders, and weekly reports.
// ============================================================

import { DEFAULT_CURRENCY, formatCurrency, formatINR } from '@/lib/currency';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

export interface TimezoneOption {
  value: string;
  label: string;
}

export const WORKSPACE_TIMEZONES: readonly TimezoneOption[] = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST, UTC+5:30)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST, UTC+4:00)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT, UTC+8:00)' },
  { value: 'Asia/Seoul', label: 'Asia/Seoul (KST, UTC+9:00)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'America/New_York', label: 'America/New_York (ET)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PT)' },
  { value: 'America/Sao_Paulo', label: 'America/Sao_Paulo (BRT, UTC-3:00)' },
  { value: 'Australia/Sydney', label: 'Australia/Sydney (AEST/AEDT)' },
  { value: 'UTC', label: 'UTC (Coordinated Universal Time)' },
] as const;

export interface WorkspaceSettings {
  timezone: string;
  logo_url: string | null;
  rera_registration_no: string | null;
  rera_portal_url: string | null;
  business_address: string | null;
}

function normalizeSafeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().replace(/\/$/, '') === trimmed
        ? trimmed
        : parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function extractWorkspaceSettings(
  raw: Record<string, unknown> | null | undefined
): WorkspaceSettings {
  const tz =
    typeof raw?.timezone === 'string' &&
    raw.timezone.trim() &&
    isValidIanaTimezone(raw.timezone.trim())
      ? raw.timezone.trim()
      : DEFAULT_TIMEZONE;

  const logoUrl =
    typeof raw?.logo_url === 'string' && raw.logo_url.trim()
      ? raw.logo_url.trim()
      : null;

  const reraNo =
    typeof raw?.rera_registration_no === 'string' &&
    raw.rera_registration_no.trim()
      ? raw.rera_registration_no.trim()
      : null;

  const reraPortalUrl = normalizeSafeHttpUrl(raw?.rera_portal_url);

  const address =
    typeof raw?.business_address === 'string' && raw.business_address.trim()
      ? raw.business_address.trim()
      : null;

  return {
    timezone: tz,
    logo_url: logoUrl,
    rera_registration_no: reraNo,
    rera_portal_url: reraPortalUrl,
    business_address: address,
  };
}

/**
 * Format a date/timestamp using the workspace's configured IANA timezone.
 */
export function formatDateInTimezone(
  value: Date | string,
  timezone?: string | null,
  options: Intl.DateTimeFormatOptions = {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const tz =
    timezone && isValidIanaTimezone(timezone) ? timezone : DEFAULT_TIMEZONE;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      ...options,
      timeZone: tz,
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * Format monetary values in the workspace currency: uses Indian L/Cr scale
 * (`formatINR`) for INR and `formatCurrency` for all other ISO-4217 codes.
 */
export function formatWorkspaceCurrency(
  value: number | null | undefined,
  currency?: string | null
): string {
  const code = (currency || DEFAULT_CURRENCY).trim().toUpperCase();
  const amount = Number(value) || 0;
  if (code === 'INR') {
    return formatINR(amount);
  }
  return formatCurrency(amount, code);
}
