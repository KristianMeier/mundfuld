import {
  type Macros,
  type Meal,
  type NewEntriesInput,
  type ParseItem,
  type ParseResult,
  type SkippedItem,
  sumMacros,
} from '@mundfuld/shared';
import { da } from '@/i18n/da';
import { formatDa } from './format';

/** One line on the review screen: an AI item, its proposed food (or none) and its amount. */
export type ReviewRow = {
  key: string;
  item: ParseItem;
};

export function rowsFrom(result: ParseResult): ReviewRow[] {
  return result.items.map((item, i) => ({ key: `${result.aiRequestId}-${i}`, item }));
}

const UNIT_PLURAL: Record<string, string> = {
  skive: 'skiver',
  kop: 'kopper',
  portion: 'portioner',
  håndfuld: 'håndfulde',
  pakke: 'pakker',
};

/** "2 skiver ≈ 90 g" or "90 g" (same as the web's amountLabel). */
export function amountLabel(q: ParseItem['quantity']): string {
  const grams = `${formatDa(q.grams)} ${da.units.g}`;
  if (!q.unit || !q.unitCount || q.unit === 'g') return grams;
  const unit = q.unitCount === 1 ? q.unit : (UNIT_PLURAL[q.unit] ?? q.unit);
  return `${formatDa(q.unitCount)} ${unit} ≈ ${grams}`;
}

/** "Vi har ikke taget 5 kg kartofler med – …" */
export function skippedLabel(s: SkippedItem): string {
  const amount =
    s.grams >= 1000 ? `${formatDa(s.grams / 1000)} kg` : `${formatDa(s.grams)} ${da.units.g}`;
  return da.review.skipped(amount, s.aiName);
}

/** Totals of the rows that will be saved (rows without a match are not saved). */
export function reviewTotals(rows: readonly ReviewRow[]): Macros {
  return sumMacros(rows.flatMap((r) => (r.item.match ? [r.item.match.computed] : [])));
}

export function unmatchedCount(rows: readonly ReviewRow[]): number {
  return rows.filter((r) => !r.item.match).length;
}

/**
 * The POST /api/diary/entries body for the matched rows, or null when there is nothing to
 * save. Nutrition is never sent – the server computes it from the food and the grams.
 */
export function entriesFrom(
  rows: readonly ReviewRow[],
  opts: { date: string; meal: Meal; aiRequestId: string },
): NewEntriesInput | null {
  const items = rows.flatMap((r) => {
    const match = r.item.match;
    if (!match) return [];
    const { grams, unit, unitCount } = r.item.quantity;
    const unitOk = !!unit && unit.length <= 20 && !!unitCount && unitCount > 0 && unitCount <= 100;
    return [
      {
        foodId: match.foodId,
        grams,
        unit: unitOk ? unit : null,
        unitCount: unitOk ? unitCount : null,
        logSource: 'text' as const,
      },
    ];
  });
  if (items.length === 0) return null;
  return {
    date: opts.date,
    meal: opts.meal,
    aiRequestId: opts.aiRequestId,
    items: items.slice(0, 30),
  };
}
