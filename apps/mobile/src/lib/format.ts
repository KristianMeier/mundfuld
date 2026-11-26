/** Danish formatting without Intl, so it is identical in Hermes, Node and Jest (SPEC.md 13). */

/** 1234.5 → "1.234,5"; whole numbers get no decimals. */
export function formatDa(n: number, maxDecimals = 1): string {
  const factor = 10 ** maxDecimals;
  const rounded = Math.round(Math.abs(n) * factor) / factor;
  const [int = '0', frac] = String(rounded).split('.');
  const withDots = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sign = n < 0 && rounded !== 0 ? '-' : '';
  return frac ? `${sign}${withDots},${frac}` : `${sign}${withDots}`;
}

/** Local calendar date as YYYY-MM-DD (diary dates are local, SPEC.md 7). */
export function localDateString(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local wall-clock time as "YYYY-MM-DDTHH:mm" (no time zone), as /api/log/parse expects. */
export function localTimeString(d = new Date()): string {
  return `${localDateString(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const DAYS = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const MONTHS = [
  'jan.',
  'feb.',
  'mar.',
  'apr.',
  'maj',
  'jun.',
  'jul.',
  'aug.',
  'sep.',
  'okt.',
  'nov.',
  'dec.',
];

/** "torsdag 26. nov." (SPEC.md 13). */
export function formatDayDa(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12);
  return `${DAYS[date.getDay()]} ${date.getDate()}. ${MONTHS[date.getMonth()]}`;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}
