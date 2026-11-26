/** Local calendar dates as YYYY-MM-DD strings (diary dates are local, SPEC.md 7). */

export function localDateString(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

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

export function isValidDateString(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return localDateString(parseLocalDate(s)) === s;
}

const dayFormat = new Intl.DateTimeFormat('da-DK', {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
});

/** "torsdag 26. nov." (SPEC.md 13). */
export function formatDayDa(s: string): string {
  return dayFormat.format(parseLocalDate(s));
}
