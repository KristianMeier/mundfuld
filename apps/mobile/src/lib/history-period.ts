import {
  type HistoryDay,
  type HistoryResponse,
  addIsoDays,
  dateRange,
  historyAverages,
  mondayOf,
} from '@mundfuld/shared';
import type { HistoryRange } from './history-cache';

/**
 * Date arithmetic for Historik's "Uge · Måned" on YYYY-MM-DD strings (UTC, like the shared
 * helpers – never the local time zone). A week is Monday–Sunday; a month is the calendar month
 * (28–31 days, well inside the API's 92-day limit).
 */

/** "2026-11-17" → "2026-11-01". */
export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** First day of the month `n` months from `start` (a first of the month). */
export function addMonths(start: string, n: number): string {
  const [y, m] = start.split('-').map(Number);
  const index = (y ?? 1970) * 12 + ((m ?? 1) - 1) + n;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
}

/** The first day of the period that contains `date`. */
export function periodStart(range: HistoryRange, date: string): string {
  return range === 'week' ? mondayOf(date) : monthStart(date);
}

/** The last day of the period starting at `from` (inclusive, for GET /api/history). */
export function periodEnd(range: HistoryRange, from: string): string {
  return range === 'week' ? addIsoDays(from, 6) : addIsoDays(addMonths(from, 1), -1);
}

/** The next (+1) or previous (-1) period's first day. */
export function stepPeriod(range: HistoryRange, from: string, n: number): string {
  return range === 'week' ? addIsoDays(from, 7 * n) : addMonths(from, n);
}

/** ISO 8601 week number of the week starting on `monday`. */
export function isoWeek(monday: string): number {
  const thursday = addIsoDays(monday, 3);
  const year = thursday.slice(0, 4);
  const dayOfYear = dateRange(`${year}-01-01`, thursday).length;
  return Math.floor((dayOfYear - 1) / 7) + 1;
}

/**
 * Before the first answer for a period: its days with nothing logged (shown dimmed), so the
 * screen has its shape at once instead of a spinner. Targets from the last known answer.
 */
export function placeholderHistory(
  range: HistoryRange,
  from: string,
  targets: HistoryResponse['targets'] | null,
): HistoryResponse {
  const zero = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  const to = periodEnd(range, from);
  return {
    from,
    to,
    days: dateRange(from, to).map((date) => ({
      date,
      entryCount: 0,
      totals: zero,
    })),
    targets: targets ?? { kcal: null, protein: null },
  };
}

export type WeekSummary = {
  monday: string;
  week: number;
  /** The week's days inside the month. */
  from: string;
  to: string;
  averages: ReturnType<typeof historyAverages>;
};

/** Month view's table: one row per (part of a) week, averages over its logged days. */
export function weeksOf(days: readonly HistoryDay[]): WeekSummary[] {
  const groups = new Map<string, HistoryDay[]>();
  for (const d of days) {
    const m = mondayOf(d.date);
    groups.set(m, [...(groups.get(m) ?? []), d]);
  }
  return [...groups.entries()].map(([monday, list]) => ({
    monday,
    week: isoWeek(monday),
    from: list[0]?.date ?? monday,
    to: list[list.length - 1]?.date ?? monday,
    averages: historyAverages(list),
  }));
}
