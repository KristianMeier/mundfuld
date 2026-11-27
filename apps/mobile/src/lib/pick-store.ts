import type { FoodDetail } from '@mundfuld/shared';

/**
 * "Søg selv" from the review screen (pick mode). The review registers a handler with
 * startPick() and opens `/search?pick=1`; the search screen shows "Vælg" instead of saving and
 * hands the chosen food and amount back with completePick(), then calls router.back().
 * Kept in memory only (like the web's ReviewDraftService) – nothing is saved.
 */
export type PickedFood = {
  food: FoodDetail;
  grams: number;
  unit: string | null;
  unitCount: number | null;
};

let handler: ((p: PickedFood) => void) | null = null;

/** Registers the handler; then `router.push('/search?pick=1')`. Replaces an earlier one. */
export function startPick(onPick: (p: PickedFood) => void): void {
  handler = onPick;
}

/** Delivers the food to the handler once. false when nobody is waiting (e.g. after a reload). */
export function completePick(p: PickedFood): boolean {
  const h = handler;
  handler = null;
  if (!h) return false;
  h(p);
  return true;
}

export function cancelPick(): void {
  handler = null;
}

export function isPicking(): boolean {
  return handler !== null;
}
