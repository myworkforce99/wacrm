import { describe, expect, it } from 'vitest';
import {
  combineLocalDateAndTime,
  getQuickScheduleDateTime,
  isFutureSchedule,
  isoToLocalDateKey,
  isoToLocalDateTimeInput,
  parseLocalDateTime,
  splitLocalDateTime,
  toLocalDateString,
  toLocalDateTimeString,
} from './schedule-time';

describe('social schedule time helpers', () => {
  it('formats local date and datetime strings without UTC day shift', () => {
    const sample = new Date(2026, 11, 5, 4, 15, 0, 0);
    expect(toLocalDateString(sample)).toBe('2026-12-05');
    expect(toLocalDateTimeString(sample)).toBe('2026-12-05T04:15');
  });

  it('converts stored UTC ISO timestamps to local picker input values cleanly', () => {
    const localTarget = new Date(2026, 11, 5, 18, 30, 0, 0);
    const iso = localTarget.toISOString();
    expect(isoToLocalDateTimeInput(iso)).toBe('2026-12-05T18:30');
    expect(isoToLocalDateKey(iso)).toBe('2026-12-05');
  });

  it('rejects malformed or impossible calendar dates when parsing local datetime', () => {
    expect(parseLocalDateTime('')).toBeNull();
    expect(parseLocalDateTime('2026-02-31T10:00')).toBeNull();
    expect(parseLocalDateTime('2026-12-05T25:00')).toBeNull();
    expect(parseLocalDateTime('2026-12-05T10:30')).toBeInstanceOf(Date);
  });

  it('auto-populates a future default time when picking only a date', () => {
    const morning = new Date(2026, 11, 5, 9, 10, 0, 0);
    // Picking today picks a rounded future slot (> 09:10)
    const todayCombined = combineLocalDateAndTime('2026-12-05', '', morning);
    expect(todayCombined).toBe('2026-12-05T10:30');
    expect(isFutureSchedule(todayCombined, morning)).toBe(true);

    // Picking a future day defaults cleanly to 10:00 AM
    expect(combineLocalDateAndTime('2026-12-08', '', morning)).toBe(
      '2026-12-08T10:00'
    );

    // Preserves explicit user-picked time
    expect(combineLocalDateAndTime('2026-12-08', '16:45', morning)).toBe(
      '2026-12-08T16:45'
    );

    // Splits back cleanly
    expect(splitLocalDateTime('2026-12-08T16:45')).toEqual({
      date: '2026-12-08',
      time: '16:45',
    });
  });

  it('computes quick schedule presets in the future', () => {
    const now = new Date(2026, 11, 5, 14, 20, 0, 0);
    expect(getQuickScheduleDateTime('1h', now)).toBe('2026-12-05T15:20');
    expect(getQuickScheduleDateTime('3h', now)).toBe('2026-12-05T17:20');
    expect(getQuickScheduleDateTime('tomorrow', now)).toBe('2026-12-06T10:00');
    expect(getQuickScheduleDateTime('3d', now)).toBe('2026-12-08T10:00');

    expect(isFutureSchedule('2026-12-05T14:19', now)).toBe(false);
    expect(isFutureSchedule('2026-12-05T14:21', now)).toBe(true);
  });
});
