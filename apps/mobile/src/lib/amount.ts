import { type PortionUnit, gramsFromUnit, isToppingSlice } from '@mundfuld/shared';
import { da } from '@/i18n/da';
import { formatDa } from './format';

/** An amount as the API takes it (POST /api/diary/entries, PATCH, pick). */
export type Amount = { grams: number; unit: string | null; unitCount: number | null };

/** The amount picker's state: a count typed by the user and a unit ('g' or a portion unit). */
export type AmountState = { unit: string; countText: string };

/** Parses user input that may use a Danish decimal comma ("82,5"). Returns null if invalid. */
export function parseDaNumber(input: string): number | null {
  const t = input.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

function countText(n: number): string {
  return String(n).replace('.', ',');
}

/** Start value: an existing amount, else the food's slice/piece unit, else 100 g (as web). */
export function initialAmountState(
  units: readonly PortionUnit[],
  init?: Amount | null,
): AmountState {
  if (init) {
    if (init.unit && init.unitCount && units.some((u) => u.unit === init.unit)) {
      return { unit: init.unit, countText: countText(init.unitCount) };
    }
    return { unit: 'g', countText: countText(init.grams) };
  }
  const specific = units.find((u) => u.unit === 'skive' || u.unit === 'stk');
  return specific ? { unit: specific.unit, countText: '1' } : { unit: 'g', countText: '100' };
}

/** The amount for a state, or null when it is not a valid amount (0 < grams ≤ 5000). */
export function amountFrom(state: AmountState, units: readonly PortionUnit[]): Amount | null {
  const count = parseDaNumber(state.countText);
  if (count === null) return null;
  let grams: number;
  if (state.unit === 'g') grams = count;
  else {
    const per = units.find((u) => u.unit === state.unit)?.grams;
    if (per === undefined) return null;
    grams = gramsFromUnit(count, per);
  }
  if (!(grams > 0 && grams <= 5000)) return null;
  if (state.unit === 'g') return { grams, unit: null, unitCount: null };
  if (count > 100) return null;
  return { grams, unit: state.unit, unitCount: count };
}

/** Switching unit keeps the same amount where possible ("100 g" → "2 skiver"). */
export function changeUnit(
  state: AmountState,
  next: string,
  units: readonly PortionUnit[],
): AmountState {
  const current = amountFrom(state, units);
  if (!current) return { unit: next, countText: state.countText };
  if (next === 'g') return { unit: 'g', countText: String(Math.round(current.grams)) };
  const per = units.find((u) => u.unit === next)?.grams;
  if (!per) return { unit: next, countText: state.countText };
  return {
    unit: next,
    countText: countText(Math.max(0.5, Math.round((current.grams / per) * 2) / 2)),
  };
}

/** − / + buttons: 10 g or half a unit. */
export function stepAmount(state: AmountState, direction: 1 | -1): AmountState {
  const c = parseDaNumber(state.countText) ?? 0;
  const delta = state.unit === 'g' ? 10 : 0.5;
  const next = Math.max(delta, Math.round((c + direction * delta) * 10) / 10);
  return { unit: state.unit, countText: countText(next) };
}

/** "skive" / "skiver" / "gram" (da.units). */
export function unitName(unit: string, count = 1): string {
  if (count !== 1) {
    const plural = da.unitNames.plural[unit];
    if (plural) return plural;
  }
  return da.unitNames.names[unit] ?? unit;
}

/**
 * "2 skiver", "0,5 kop" – or "pålæg til 2 skiver" for leverpostej and other toppings, where
 * Claude's "skive" means slices of bread (isToppingSlice in shared). Wording only.
 */
export function unitCountText(unitCount: number, unit: string, category?: string | null): string {
  const text = `${formatDa(unitCount)} ${unitName(unit, unitCount)}`;
  return isToppingSlice(unit, category) ? da.units.toppingFor(text) : text;
}

/** "2 skiver · 90 g", "pålæg til 2 skiver · 35 g" or "90 g" (as the web diary). */
export function entryAmountText(e: Amount & { category?: string | null }): string {
  const g = `${formatDa(e.grams)} ${da.units.g}`;
  if (e.unit && e.unitCount) return `${unitCountText(e.unitCount, e.unit, e.category)} · ${g}`;
  return g;
}
