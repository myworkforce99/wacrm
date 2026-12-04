/**
 * Local-timezone date/time formatting and validation helpers for Social Media
 * post scheduling and calendar rendering.
 *
 * HTML `<input type="date">`, `<input type="time">`, and `<input type="datetime-local">`
 * operate strictly in the user's local wall-clock timezone, whereas Supabase
 * `TIMESTAMPTZ` columns store UTC ISO strings. Converting via `.toISOString()`
 * for local inputs shifts times by the local UTC offset; these helpers keep
 * local picker values and calendar day keys consistent across timezones.
 */

export type QuickSchedulePreset = '1h' | '3h' | 'tomorrow' | '3d';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function toLocalTimeString(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function toLocalDateTimeString(date: Date): string {
  return `${toLocalDateString(date)}T${toLocalTimeString(date)}`;
}

/**
 * Parse a `YYYY-MM-DDTHH:mm` string in the local timezone.
 * Rejects impossible calendar dates such as `2026-02-31T10:00`.
 */
export function parseLocalDateTime(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hours = Number(match[4]);
  const minutes = Number(match[5]);

  if (hours > 23 || minutes > 59) return null;

  const parsed = new Date(year, month, day, hours, minutes, 0, 0);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  return parsed;
}

/**
 * Convert a stored ISO timestamp into a local `YYYY-MM-DDTHH:mm` string for
 * composer inputs when editing an existing post.
 */
export function isoToLocalDateTimeInput(
  iso: string | null | undefined
): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return toLocalDateTimeString(date);
}

/**
 * Convert a stored ISO timestamp into a local `YYYY-MM-DD` calendar key.
 */
export function isoToLocalDateKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso.split('T')[0] ?? '';
  }
  return toLocalDateString(date);
}

export function splitLocalDateTime(localDateTime: string): {
  date: string;
  time: string;
} {
  if (!localDateTime) return { date: '', time: '' };
  const [date = '', timeRaw = ''] = localDateTime.split('T');
  return {
    date,
    time: timeRaw.slice(0, 5),
  };
}

/**
 * Build a smart local `YYYY-MM-DDTHH:mm` string from separate Date & Time inputs.
 * When the user picks a date before specifying a time, auto-fills a sensible
 * default future time (`10:00` for future dates, or next ~1h future slot today).
 */
export function combineLocalDateAndTime(
  dateStr: string,
  timeStr: string,
  now: Date = new Date()
): string {
  const trimmedDate = dateStr.trim();
  if (!trimmedDate) return '';

  const cleanTime = /^\d{2}:\d{2}$/.test(timeStr.trim())
    ? timeStr.trim()
    : null;
  if (cleanTime) {
    return `${trimmedDate}T${cleanTime}`;
  }

  const todayStr = toLocalDateString(now);
  if (trimmedDate === todayStr) {
    const candidate = new Date(now.getTime() + 60 * 60 * 1000);
    // Round minutes down cleanly to :00 / :30 when possible, else keep +15m
    const mins = candidate.getMinutes();
    if (mins < 30) {
      candidate.setMinutes(30, 0, 0);
    } else {
      candidate.setMinutes(0, 0, 0);
      candidate.setHours(candidate.getHours() + 1);
    }
    if (toLocalDateString(candidate) !== todayStr) {
      // Near midnight (< 23:00 -> next day): fall back to 23:55 today if still future
      const endOfToday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        23,
        55,
        0,
        0
      );
      return endOfToday.getTime() > now.getTime()
        ? `${todayStr}T23:55`
        : toLocalDateTimeString(candidate);
    }
    return toLocalDateTimeString(candidate);
  }

  return `${trimmedDate}T10:00`;
}

export function getQuickScheduleDateTime(
  preset: QuickSchedulePreset,
  now: Date = new Date()
): string {
  const target = new Date(now.getTime());
  if (preset === '1h') {
    target.setMinutes(target.getMinutes() + 60, 0, 0);
    return toLocalDateTimeString(target);
  }
  if (preset === '3h') {
    target.setMinutes(target.getMinutes() + 180, 0, 0);
    return toLocalDateTimeString(target);
  }
  if (preset === 'tomorrow') {
    target.setDate(target.getDate() + 1);
    target.setHours(10, 0, 0, 0);
    return toLocalDateTimeString(target);
  }
  // '3d'
  target.setDate(target.getDate() + 3);
  target.setHours(10, 0, 0, 0);
  return toLocalDateTimeString(target);
}

export function isFutureSchedule(
  localDateTime: string,
  now: Date = new Date()
): boolean {
  const parsed = parseLocalDateTime(localDateTime);
  if (!parsed) return false;
  return parsed.getTime() > now.getTime();
}
