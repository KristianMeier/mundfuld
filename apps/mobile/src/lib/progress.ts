/**
 * Maths behind the plate (DESIGN.md): the calorie ring and the three macro bars. Pure functions
 * so they can be tested without rendering.
 */

/** 0–1 of a target; 0 without a (positive) target or a negative/NaN value. Over the target = 1. */
export function fraction(value: number, target: number | null | undefined): number {
  if (!target || target <= 0 || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(1, value / target);
}

/** The SVG stroke for a ring arc: dash length on a circle of radius r (starting at 12 o'clock). */
export function ringArc(
  radius: number,
  progress: number,
): { circumference: number; dash: number; gap: number } {
  const circumference = 2 * Math.PI * radius;
  const p = Math.max(0, Math.min(1, progress));
  const dash = circumference * p;
  return { circumference, dash, gap: circumference - dash };
}

export type MacroTotals = { protein: number; carbs: number; fat: number };
export type MacroBars = Record<keyof MacroTotals, number>;

/** Energy per gram (Atwater). Only used to scale bars that have no target. */
const KCAL_PER_G: MacroTotals = { protein: 4, carbs: 4, fat: 9 };

/**
 * Bar fill for each macro: progress towards its target when the user has one (only protein can
 * have a target), otherwise the macro's share of the day's macro energy – so the three bars
 * still show the shape of the day without inventing goals.
 */
export function macroBars(totals: MacroTotals, proteinTarget: number | null): MacroBars {
  const energy = {
    protein: Math.max(0, totals.protein) * KCAL_PER_G.protein,
    carbs: Math.max(0, totals.carbs) * KCAL_PER_G.carbs,
    fat: Math.max(0, totals.fat) * KCAL_PER_G.fat,
  };
  const sum = energy.protein + energy.carbs + energy.fat;
  const share = (k: keyof MacroTotals) => (sum > 0 ? energy[k] / sum : 0);
  return {
    protein: proteinTarget ? fraction(totals.protein, proteinTarget) : share('protein'),
    carbs: share('carbs'),
    fat: share('fat'),
  };
}
