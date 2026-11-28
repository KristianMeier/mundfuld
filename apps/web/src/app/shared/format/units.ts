import { isToppingSlice } from '@mundfuld/shared';
import { da } from '../i18n/da';
import { formatDa } from './number';

/**
 * "2 skiver", "0,5 kop" – or "pålæg til 2 skiver" for leverpostej and other toppings, where
 * Claude's "skive" means slices of bread (shared units.ts). Wording only; grams are unchanged.
 */
export function unitCountText(
  unitCount: number,
  unit: string,
  category: string | null | undefined,
): string {
  const name =
    unitCount <= 1
      ? (da.units.names[unit] ?? unit)
      : (da.units.plural[unit] ?? da.units.names[unit] ?? unit);
  const text = `${formatDa(unitCount, 1)} ${name}`;
  return isToppingSlice(unit, category) ? da.units.toppingFor(text) : text;
}
