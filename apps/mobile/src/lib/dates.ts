import { localDateString } from './format';

/** Date arithmetic on local YYYY-MM-DD strings (same rules as apps/web shared/format/date.ts). */

/** Parses YYYY-MM-DD as a local date at noon (avoids DST edge cases). */
export function parseLocalDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12);
}

export function addDays(s: string, days: number): string {
  const d = parseLocalDate(s);
  d.setDate(d.getDate() + days);
  return localDateString(d);
}

export function isValidDateString(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return localDateString(parseLocalDate(s)) === s;
}

/** A route param (string | string[] | undefined) as a valid date, else the fallback. */
export function dateParam(value: unknown, fallback: string): string {
  const v = Array.isArray(value) ? value[0] : value;
  return isValidDateString(v) ? v : fallback;
}
