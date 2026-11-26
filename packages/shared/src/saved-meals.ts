import * as z from 'zod/mini';
import { IsoDate, Meal } from './diary.js';
import { FoodSource } from './foods.js';

/** Most saved meals one user can keep (keeps the search page list short and the table small). */
export const SAVED_MEALS_MAX = 50;
export const SAVED_MEAL_NAME_MAX = 60;

const MacrosSchema = z.object({
  kcal: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
});

/** One food in a saved meal. Nutrition is computed from the current food data, never stored. */
export const SavedMealItem = z.object({
  foodId: z.string(),
  foodName: z.string(),
  source: FoodSource,
  grams: z.number(),
  unit: z.nullable(z.string()),
  unitCount: z.nullable(z.number()),
});
export type SavedMealItem = z.infer<typeof SavedMealItem>;

export const SavedMeal = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  items: z.array(SavedMealItem),
  /** Sum for the items with complete nutrition today (computed on the server). */
  totals: MacrosSchema,
});
export type SavedMeal = z.infer<typeof SavedMeal>;

/** GET /api/saved-meals */
export const SavedMealsResponse = z.object({ meals: z.array(SavedMeal) });
export type SavedMealsResponse = z.infer<typeof SavedMealsResponse>;

/**
 * POST /api/saved-meals: "Gem som måltid" on a diary meal. The server copies the foods and
 * amounts of that meal on that date – the client never sends foods or numbers.
 */
export const NewSavedMealInput = z.object({
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(SAVED_MEAL_NAME_MAX)),
  date: IsoDate,
  meal: Meal,
});
export type NewSavedMealInput = z.infer<typeof NewSavedMealInput>;

/** POST /api/saved-meals/:id/log: log the saved meal into a diary meal (logSource 'repeat'). */
export const LogSavedMealInput = z.object({ date: IsoDate, meal: Meal });
export type LogSavedMealInput = z.infer<typeof LogSavedMealInput>;
