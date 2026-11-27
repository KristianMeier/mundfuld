import {
  type FoodCandidate,
  type Macros,
  type Meal,
  type NewEntriesInput,
  type ParseResult,
  type PortionUnit,
  type SkippedItem,
  gramsFromUnit,
  nutritionForGrams,
  sumMacros,
} from '@mundfuld/shared';
import { da } from '@/i18n/da';
import { formatDa } from './format';
import type { PickedFood } from './pick-store';

/** The AI log sources the review screen saves with (LogSource in shared). */
export type AiLogSource = 'text' | 'voice' | 'photo' | 'photo_voice';

/** An amount in grams, optionally as a household unit ("2 skiver ≈ 90 g"). */
export type Amount = { grams: number; unit: string | null; unitCount: number | null };

/**
 * One line on the review screen (same shape as the web's ReviewRow): the AI's name, the
 * proposed food (or none), the other candidates and the amount the user may edit.
 */
export type ReviewRow = {
  key: string;
  aiName: string;
  candidate: FoodCandidate | null;
  alternatives: FoodCandidate[];
  amount: Amount;
  needsReview: boolean;
};

export function rowsFrom(result: ParseResult): ReviewRow[] {
  return result.items.map((item, i) => ({
    key: `${result.aiRequestId}-${i}`,
    aiName: item.aiName,
    candidate: item.match,
    alternatives: item.alternatives,
    amount: {
      grams: item.quantity.grams,
      unit: item.quantity.unit ?? null,
      unitCount: item.quantity.unitCount ?? null,
    },
    needsReview: item.needsReview,
  }));
}

/** "skive"/"skiver"; unknown units are shown as they are. */
export function unitName(unit: string, count: number | null): string {
  const { names, plural } = da.aiLog.units;
  if (count === 1) return names[unit] ?? unit;
  return plural[unit] ?? names[unit] ?? unit;
}

/** "2 skiver ≈ 90 g" or "90 g" (same as the web's amountLabel). */
export function amountLabel(a: {
  grams: number;
  unit?: string | null;
  unitCount?: number | null;
}): string {
  const grams = `${formatDa(a.grams)} ${da.units.g}`;
  if (!a.unit || !a.unitCount || a.unit === 'g') return grams;
  return `${formatDa(a.unitCount)} ${unitName(a.unit, a.unitCount)} ≈ ${grams}`;
}

/** "Vi har ikke taget 5 kg kartofler med – …" */
export function skippedLabel(s: SkippedItem): string {
  const amount =
    s.grams >= 1000 ? `${formatDa(s.grams / 1000)} kg` : `${formatDa(s.grams)} ${da.units.g}`;
  return da.review.skipped(amount, s.aiName);
}

/** Nutrition shown for a row (preview only – the server recomputes when saving). */
export function rowNutrition(row: ReviewRow): Macros | null {
  return row.candidate ? nutritionForGrams(row.candidate.per100g, row.amount.grams) : null;
}

/** Totals of the rows that will be saved (rows without a match are not saved). */
export function reviewTotals(rows: readonly ReviewRow[]): Macros {
  return sumMacros(
    rows.flatMap((r) =>
      r.candidate ? [nutritionForGrams(r.candidate.per100g, r.amount.grams)] : [],
    ),
  );
}

export function unmatchedCount(rows: readonly ReviewRow[]): number {
  return rows.filter((r) => !r.candidate).length;
}

/** Picking an alternative keeps the grams; the old match becomes an alternative (as on web). */
export function chooseAlternative(row: ReviewRow, alt: FoodCandidate): ReviewRow {
  const others = row.alternatives.filter((a) => a.foodId !== alt.foodId);
  return {
    ...row,
    candidate: alt,
    alternatives: row.candidate ? [row.candidate, ...others] : others,
    amount: { grams: row.amount.grams, unit: null, unitCount: null },
    needsReview: false,
  };
}

/** Amounts above this are rejected by the amount editor (the web's AmountPicker uses 5000). */
export const AMOUNT_MAX_GRAMS = 5000;

/** "1,5" or "1.5" → 1.5; anything else → null. */
export function parseDaNumber(text: string): number | null {
  const t = text.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** A number as the user types it in Danish ("1,5"). */
export function daInput(n: number): string {
  return String(Math.round(n * 10) / 10).replace('.', ',');
}

/**
 * The amount for a count in grams ('g') or in one of the food's household units, or null when
 * it is not a valid amount (0, empty, over 5 kg or an unknown unit).
 */
export function amountFrom(
  countText: string,
  unit: string,
  units: readonly PortionUnit[],
): Amount | null {
  const count = parseDaNumber(countText);
  if (count === null) return null;
  let grams: number;
  if (unit === 'g') grams = count;
  else {
    const per = units.find((u) => u.unit === unit)?.grams;
    if (!per) return null;
    grams = gramsFromUnit(count, per);
  }
  if (!(grams > 0) || grams > AMOUNT_MAX_GRAMS) return null;
  return unit === 'g' ? { grams, unit: null, unitCount: null } : { grams, unit, unitCount: count };
}

/** Where the amount editor starts: the row's unit if the food has it, else grams. */
export function editorStart(
  amount: Amount,
  units: readonly PortionUnit[],
): { unit: string; countText: string } {
  if (amount.unit && amount.unitCount && units.some((u) => u.unit === amount.unit)) {
    return { unit: amount.unit, countText: daInput(amount.unitCount) };
  }
  return { unit: 'g', countText: daInput(amount.grams) };
}

/** Switching unit keeps (about) the same amount, like the web's AmountPicker. */
export function convertCount(
  grams: number | null,
  next: string,
  units: readonly PortionUnit[],
): string | null {
  if (grams === null) return null;
  if (next === 'g') return String(Math.round(grams));
  const per = units.find((u) => u.unit === next)?.grams;
  if (!per) return null;
  return daInput(Math.max(0.5, Math.round((grams / per) * 2) / 2));
}

/** − / + steps 10 g or half a unit. */
export function stepCount(countText: string, unit: string, direction: 1 | -1): string {
  const c = parseDaNumber(countText) ?? 0;
  const delta = unit === 'g' ? 10 : 0.5;
  return daInput(Math.max(delta, Math.round((c + direction * delta) * 10) / 10));
}

/**
 * The POST /api/diary/entries body for the matched rows, or null when there is nothing to
 * save. Nutrition is never sent – the server computes it from the food and the grams.
 */
export function entriesFrom(
  rows: readonly ReviewRow[],
  opts: { date: string; meal: Meal; aiRequestId: string; logSource: AiLogSource },
): NewEntriesInput | null {
  const items = rows.flatMap((r) => {
    if (!r.candidate) return [];
    const { grams, unit, unitCount } = r.amount;
    const unitOk = !!unit && unit.length <= 20 && !!unitCount && unitCount > 0 && unitCount <= 100;
    return [
      {
        foodId: r.candidate.foodId,
        grams,
        unit: unitOk ? unit : null,
        unitCount: unitOk ? unitCount : null,
        logSource: opts.logSource,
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

/** A food chosen with "Søg selv" (pick mode in the search screen) as a review candidate. */
export function candidateFromPick(p: PickedFood): FoodCandidate {
  const { kcal, protein, carbs, fat } = p.food.per100g;
  return {
    foodId: p.food.id,
    name: p.food.name,
    source: p.food.source,
    score: 1,
    per100g: { kcal: kcal ?? 0, protein: protein ?? 0, carbs: carbs ?? 0, fat: fat ?? 0 },
    computed: nutritionForGrams(p.food.per100g, p.grams),
  };
}

/** Replaces a row's food and amount with the picked one ("Søg selv"). */
export function applyPick(row: ReviewRow, p: PickedFood): ReviewRow {
  const others = row.alternatives.filter((a) => a.foodId !== p.food.id);
  return {
    ...row,
    candidate: candidateFromPick(p),
    alternatives:
      row.candidate && row.candidate.foodId !== p.food.id ? [row.candidate, ...others] : others,
    amount: { grams: p.grams, unit: p.unit, unitCount: p.unitCount },
    needsReview: false,
  };
}

/** A new row for "Tilføj vare manuelt". */
export function rowFromPick(key: string, p: PickedFood): ReviewRow {
  return {
    key,
    aiName: p.food.name,
    candidate: candidateFromPick(p),
    alternatives: [],
    amount: { grams: p.grams, unit: p.unit, unitCount: p.unitCount },
    needsReview: false,
  };
}
