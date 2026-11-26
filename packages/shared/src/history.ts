import * as z from 'zod/mini';
import { IsoDate } from './diary.js';
import { type Macros, round1 } from './nutrition.js';

/** Longest range GET /api/history accepts, inclusive (about one quarter). */
export const HISTORY_MAX_DAYS = 92;

/** Whole days from `from` to `to` (both YYYY-MM-DD), computed in UTC so DST never matters. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** YYYY-MM-DD plus n calendar days (UTC arithmetic on a date string, no local timezone). */
export function addIsoDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Every date from `from` to `to`, inclusive. */
export function dateRange(from: string, to: string): string[] {
  const n = daysBetween(from, to);
  return Array.from({ length: Math.max(0, n + 1) }, (_, i) => addIsoDays(from, i));
}

/** Monday of the week that contains `date` (Danish weeks start on Monday). */
export function mondayOf(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addIsoDays(date, -((weekday + 6) % 7));
}

/** GET /api/history?from=&to= (both inclusive, the user's local dates). */
export const HistoryQuery = z.object({ from: IsoDate, to: IsoDate }).check(
  z.refine((q) => {
    const n = daysBetween(q.from, q.to);
    return n >= 0 && n < HISTORY_MAX_DAYS;
  }, 'Ugyldigt interval'),
);
export type HistoryQuery = z.infer<typeof HistoryQuery>;

const MacrosSchema = z.object({
  kcal: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
});

export const HistoryDay = z.object({
  date: z.string(),
  /** 0 = nothing logged that day (shown neutrally, not as "0 kcal eaten"). */
  entryCount: z.number(),
  totals: MacrosSchema,
});
export type HistoryDay = z.infer<typeof HistoryDay>;

/** One row per date in the range, gaps included, oldest first. */
export const HistoryResponse = z.object({
  from: z.string(),
  to: z.string(),
  targets: z.object({ kcal: z.nullable(z.number()), protein: z.nullable(z.number()) }),
  days: z.array(HistoryDay),
});
export type HistoryResponse = z.infer<typeof HistoryResponse>;

/**
 * Averages over the days that have entries. Days without entries are left out: an empty
 * day usually means "not logged", not "ate nothing", so counting it as 0 would mislead.
 */
export function historyAverages(
  days: readonly HistoryDay[],
): { loggedDays: number; kcal: number; protein: number } | null {
  const logged = days.filter((d) => d.entryCount > 0);
  if (logged.length === 0) return null;
  const sum = logged.reduce<Pick<Macros, 'kcal' | 'protein'>>(
    (a, d) => ({ kcal: a.kcal + d.totals.kcal, protein: a.protein + d.totals.protein }),
    { kcal: 0, protein: 0 },
  );
  return {
    loggedDays: logged.length,
    kcal: Math.round(sum.kcal / logged.length),
    protein: round1(sum.protein / logged.length),
  };
}
