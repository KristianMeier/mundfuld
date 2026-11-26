/**
 * Nutrition helpers shared by API and web. Unit-tested in nutrition.test.ts.
 *
 * Mundfuld is a tracking app: it never asks for weight, height or age and never
 * calculates a goal. Users may set their own optional kcal and protein targets.
 */

/** Lowest daily kcal target the app accepts (responsible-app rule, SPEC.md 11). */
export const KCAL_TARGET_MIN = 1200;
export const KCAL_TARGET_MAX = 6000;
export const PROTEIN_TARGET_MIN = 20;
export const PROTEIN_TARGET_MAX = 400;

export type Macros = { kcal: number; protein: number; carbs: number; fat: number };

export type Per100gCore = {
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
};

/** Rounds kcal to whole numbers and macros to one decimal (SPEC.md 9.4). */
export function roundMacros(m: Macros): Macros {
  return {
    kcal: Math.round(m.kcal),
    protein: round1(m.protein),
    carbs: round1(m.carbs),
    fat: round1(m.fat),
  };
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Nutrition for an amount: grams / 100 × per-100 g value. Missing values count as 0
 * (the UI marks such foods as "Ufuldstændige næringsdata" before they can be chosen).
 */
export function nutritionForGrams(per100g: Per100gCore, grams: number): Macros {
  const f = grams / 100;
  return roundMacros({
    kcal: (per100g.kcal ?? 0) * f,
    protein: (per100g.protein ?? 0) * f,
    carbs: (per100g.carbs ?? 0) * f,
    fat: (per100g.fat ?? 0) * f,
  });
}

/** Sums already-rounded entries and rounds the total again (avoids float noise). */
export function sumMacros(items: readonly Macros[]): Macros {
  return roundMacros(
    items.reduce(
      (acc, m) => ({
        kcal: acc.kcal + m.kcal,
        protein: acc.protein + m.protein,
        carbs: acc.carbs + m.carbs,
        fat: acc.fat + m.fat,
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    ),
  );
}

/** Household unit → grams (SPEC.md 9.4): unitCount × grams per unit. */
export function gramsFromUnit(unitCount: number, gramsPerUnit: number): number {
  return round1(unitCount * gramsPerUnit);
}
