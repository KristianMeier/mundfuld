import * as z from 'zod/mini';

export const FoodSource = z.enum(['fcdb', 'off', 'custom']);
export type FoodSource = z.infer<typeof FoodSource>;

/** Query string for GET /api/foods/search. */
export const FoodSearchQuery = z.object({
  q: z.string().check(z.trim(), z.minLength(1), z.maxLength(100)),
  limit: z._default(z.coerce.number().check(z.int(), z.minimum(1), z.maximum(50)), 20),
});
export type FoodSearchQuery = z.infer<typeof FoodSearchQuery>;

const nullableNumber = z.nullable(z.number());

/** Nutrition per 100 g, straight from the data source. null = not provided by the source. */
export const Per100g = z.object({
  kcal: nullableNumber,
  protein: nullableNumber,
  carbs: nullableNumber,
  fat: nullableNumber,
  fiber: nullableNumber,
  sugar: nullableNumber,
  salt: nullableNumber,
});
export type Per100g = z.infer<typeof Per100g>;

export const FoodSummary = z.object({
  id: z.string(),
  name: z.string(),
  source: FoodSource,
  brand: z.nullable(z.string()),
  category: z.nullable(z.string()),
  per100g: Per100g,
  /** Match score 0–1 (only meaningful within one search). */
  score: z.number().check(z.minimum(0), z.maximum(1)),
});
export type FoodSummary = z.infer<typeof FoodSummary>;

export const FoodSearchResponse = z.object({
  items: z.array(FoodSummary),
});
export type FoodSearchResponse = z.infer<typeof FoodSearchResponse>;

/** Core values the app cannot work without (see info-about-FCDB-and-OFF.md, section 3). */
export function hasCompleteNutrition(p: Per100g): boolean {
  return p.kcal !== null && p.protein !== null && p.carbs !== null && p.fat !== null;
}
