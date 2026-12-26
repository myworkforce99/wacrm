import { describe, expect, it } from 'vitest';
import {
  dateToIsoDateString,
  dmyToIsoDate,
  formatDate,
  formatDateTime,
  formatTime,
  isoDateToDMY,
  parseDateValue,
} from './date';

describe('Indian-first date formatting helpers', () => {
  it('formats ISO timestamps in dd/mm/yyyy by default and dd MMM yyyy for medium', () => {
    const iso = '2026-12-25T10:15:00.000Z';
    expect(formatDate(iso)).toMatch(/^25\/12\/2026$/);
    expect(formatDate(iso, 'numeric')).toBe('25/12/2026');
    expect(formatDate(iso, 'medium')).toBe('25 Dec 2026');
    expect(formatDate(iso, 'long')).toBe('25 December 2026');
    expect(formatDate(iso, 'short')).toBe('25 Dec');
  });

  it('parses YYYY-MM-DD date-only strings in local time without day shift', () => {
    const parsed = parseDateValue('2026-01-05');
    expect(parsed).not.toBeNull();
    expect(parsed?.getFullYear()).toBe(2026);
    expect(parsed?.getMonth()).toBe(0);
    expect(parsed?.getDate()).toBe(5);
    expect(formatDate('2026-01-05', 'numeric')).toBe('05/01/2026');
    expect(formatDate('2026-01-05', 'medium')).toBe('05 Jan 2026');
  });

  it('returns fallback on null/invalid dates', () => {
    expect(formatDate(null, 'numeric', '—')).toBe('—');
    expect(formatDate('not-a-date', 'numeric', '—')).toBe('—');
    expect(formatDateTime(undefined, 'medium', '—')).toBe('—');
    expect(formatTime('', '—')).toBe('—');
  });

  it('formats datetimes in Indian day-first ordering (never MM/DD/YYYY)', () => {
    const outNumeric = formatDateTime('2026-12-03T09:05', 'numeric');
    expect(outNumeric.startsWith('03/12/2026')).toBe(true);

    const outMedium = formatDateTime('2026-12-03T09:05', 'medium');
    expect(outMedium.startsWith('03 Dec 2026')).toBe(true);
  });

  it('converts between YYYY-MM-DD and dd/mm/yyyy with strict calendar validation', () => {
    expect(isoDateToDMY('2026-12-25')).toBe('25/12/2026');
    expect(isoDateToDMY('')).toBe('');

    expect(dmyToIsoDate('25/12/2026')).toBe('2026-12-25');
    expect(dmyToIsoDate('29/02/2024')).toBe('2024-02-29'); // leap year
    expect(dmyToIsoDate('29/02/2026')).toBeNull(); // non-leap year
    expect(dmyToIsoDate('31/04/2026')).toBeNull(); // April has 30 days
    expect(dmyToIsoDate('12/25/2026')).toBeNull(); // rejects US MM/DD/YYYY when month > 12
    expect(dmyToIsoDate('25/12')).toBeNull();

    expect(dateToIsoDateString(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('preserves local calendar date across end-of-day ISO round-trips', () => {
    const d = parseDateValue('2026-12-31');
    expect(d).not.toBeNull();
    d!.setHours(23, 59, 59, 999);
    const iso = d!.toISOString();
    const roundTripped = parseDateValue(iso);
    expect(roundTripped).not.toBeNull();
    expect(dateToIsoDateString(roundTripped!)).toBe('2026-12-31');
    expect(formatDate(iso, 'medium')).toBe('31 Dec 2026');
  });
});
