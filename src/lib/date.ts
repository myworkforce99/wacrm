// ============================================================
// Centralized Indian-First Date & Time Formatting Helpers
//
// Why this exists:
// Browser defaults for `Date.prototype.toLocaleDateString()` and
// `toLocaleString()` fall back to the OS/Chrome UI locale — which is
// frequently `en-US` even for users in India — producing `MM/DD/YYYY`
// (`12/25/2026`) or Month-first strings (`Dec 25, 2026`). Similarly,
// native `<input type="date">` renders `mm/dd/yyyy` in `en-US` browsers.
//
// Every UI date display and date-string conversion in WaCRM routes
// through these helpers so Indian users see consistent Day-Month-Year
// (`dd/mm/yyyy` or `dd MMM yyyy`) formatting everywhere.
// ============================================================

export const DEFAULT_DATE_LOCALE = 'en-IN';

const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DMY_DATE_RE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const ISO_LOCAL_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Parse a `Date`, ISO timestamp string, `YYYY-MM-DD` date-only string, or
 * `YYYY-MM-DDTHH:mm` local datetime string into a valid local `Date` object.
 *
 * Date-only (`YYYY-MM-DD`) strings are parsed in the local calendar timezone
 * rather than UTC midnight so dates never shift backward by one day in
 * negative UTC offsets.
 */
export function parseDateValue(
  value: Date | string | null | undefined
): Date | null {
  if (value == null || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  const trimmed = value.trim();
  const dateOnlyMatch = ISO_DATE_ONLY_RE.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]) - 1;
    const day = Number(dateOnlyMatch[3]);
    const d = new Date(year, month, day);
    if (
      d.getFullYear() === year &&
      d.getMonth() === month &&
      d.getDate() === day
    ) {
      return d;
    }
    return null;
  }

  const localDtMatch = ISO_LOCAL_DATETIME_RE.exec(trimmed);
  if (localDtMatch) {
    const year = Number(localDtMatch[1]);
    const month = Number(localDtMatch[2]) - 1;
    const day = Number(localDtMatch[3]);
    const hours = Number(localDtMatch[4]);
    const minutes = Number(localDtMatch[5]);
    if (hours > 23 || minutes > 59) return null;
    const d = new Date(year, month, day, hours, minutes, 0, 0);
    if (
      d.getFullYear() === year &&
      d.getMonth() === month &&
      d.getDate() === day
    ) {
      return d;
    }
    return null;
  }

  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

export type DateFormatVariant =
  | 'numeric' // 25/12/2026
  | 'medium' // 25 Dec 2026
  | 'long' // 25 December 2026
  | 'short' // 25 Dec
  | 'weekdayShort' // Fri, 25 Dec
  | 'weekdayLong' // Friday, 25 December 2026
  | 'monthYear'; // December 2026

const DATE_VARIANT_OPTIONS: Record<
  DateFormatVariant,
  Intl.DateTimeFormatOptions
> = {
  numeric: { day: '2-digit', month: '2-digit', year: 'numeric' },
  medium: { day: '2-digit', month: 'short', year: 'numeric' },
  long: { day: '2-digit', month: 'long', year: 'numeric' },
  short: { day: '2-digit', month: 'short' },
  weekdayShort: { weekday: 'short', day: '2-digit', month: 'short' },
  weekdayLong: {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  },
  monthYear: { month: 'long', year: 'numeric' },
};

/**
 * Format a date in Indian day-first ordering (`en-IN`).
 * Defaults to `dd/mm/yyyy` (`numeric`), or pass `'medium'` (`25 Dec 2026`),
 * `'long'` (`25 December 2026`), `'short'` (`25 Dec`), etc.
 */
export function formatDate(
  value: Date | string | null | undefined,
  variant: DateFormatVariant = 'numeric',
  fallback = ''
): string {
  const date = parseDateValue(value);
  if (!date) return fallback;
  return new Intl.DateTimeFormat(
    DEFAULT_DATE_LOCALE,
    DATE_VARIANT_OPTIONS[variant]
  ).format(date);
}

export type DateTimeFormatVariant =
  | 'numeric' // 25/12/2026, 03:45 pm
  | 'medium' // 25 Dec 2026, 03:45 pm
  | 'short' // 25 Dec, 3:45 pm
  | 'weekdayShort'; // Fri, 25 Dec, 03:45 pm

const DATETIME_VARIANT_OPTIONS: Record<
  DateTimeFormatVariant,
  Intl.DateTimeFormatOptions
> = {
  numeric: {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  },
  medium: {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  },
  short: {
    day: '2-digit',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  },
  weekdayShort: {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  },
};

/**
 * Format a timestamp with both date and time in Indian day-first ordering.
 */
export function formatDateTime(
  value: Date | string | null | undefined,
  variant: DateTimeFormatVariant = 'medium',
  fallback = ''
): string {
  const date = parseDateValue(value);
  if (!date) return fallback;
  return new Intl.DateTimeFormat(
    DEFAULT_DATE_LOCALE,
    DATETIME_VARIANT_OPTIONS[variant]
  ).format(date);
}

/**
 * Format only the time portion (`03:45 pm`) using `en-IN`.
 */
export function formatTime(
  value: Date | string | null | undefined,
  fallback = ''
): string {
  const date = parseDateValue(value);
  if (!date) return fallback;
  return new Intl.DateTimeFormat(DEFAULT_DATE_LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Convert an ISO/local `YYYY-MM-DD` (or full ISO timestamp) string into
 * `dd/mm/yyyy` for display inside Indian date input controls.
 */
export function isoDateToDMY(value: string | null | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  const match = ISO_DATE_ONLY_RE.exec(trimmed);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const parsed = parseDateValue(trimmed);
  if (!parsed) return '';
  return `${pad2(parsed.getDate())}/${pad2(parsed.getMonth() + 1)}/${parsed.getFullYear()}`;
}

/**
 * Convert a `dd/mm/yyyy` user input string into canonical `YYYY-MM-DD`.
 * Returns `null` if incomplete or if the calendar date does not exist
 * (e.g. `31/02/2026`).
 */
export function dmyToIsoDate(dmy: string): string | null {
  const match = DMY_DATE_RE.exec(dmy.trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1) {
    return null;
  }
  const check = new Date(year, month - 1, day);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day
  ) {
    return null;
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Format a `Date` in the local calendar timezone as `YYYY-MM-DD`.
 */
export function dateToIsoDateString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}
