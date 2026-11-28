import * as z from 'zod/mini';
import { AiConfidence, AiUnit, ParseItem, SkippedItem } from './parse.js';
import { SAVED_MEAL_NAME_MAX } from './saved-meals.js';

/**
 * Beta "recipes" (TODO 8.7): paste a recipe as text → Claude extracts the ingredients, their
 * amounts and the number of servings – NEVER nutrition. Each ingredient goes through the same
 * matching as an AI logging; nutrition per serving = sum of the matched foods ÷ servings,
 * computed on the server from `foods`. Saved as a saved meal with the amounts for ONE serving.
 */

/** A pasted recipe (ingredients + method) fits comfortably; longer texts are rejected. */
export const RECIPE_TEXT_MAX = 6000;
/** Ingredients in one recipe (a parse allows 30 items; recipes can be longer). */
export const RECIPE_ITEMS_MAX = 40;
export const RECIPE_SERVINGS_MAX = 50;
/**
 * Believable total amount of ONE ingredient in a whole recipe. Smaller than this is a pinch
 * of spice; larger than 5 kg is not a home recipe. Outside → `skipped`.
 */
export const RECIPE_GRAMS_MIN = 0.5;
export const RECIPE_GRAMS_MAX = 5000;
/** Smallest amount stored per serving (saved_meal_items.grams must be > 0). */
export const RECIPE_SERVING_GRAMS_MIN = 0.1;

/** POST /api/recipes/parse */
export const RecipeParseRequest = z.object({
  text: z.string().check(z.trim(), z.minLength(1), z.maxLength(RECIPE_TEXT_MAX)),
});
export type RecipeParseRequest = z.infer<typeof RecipeParseRequest>;

const optionalText = (max: number) => z.optional(z.nullable(z.string().check(z.maxLength(max))));

/** One ingredient as Claude returns it (the report_recipe schema). Amounts are for the WHOLE recipe. */
export const RecipeToolItem = z.object({
  name_da: z.string().check(z.trim(), z.minLength(1), z.maxLength(120)),
  search_terms: z.optional(z.nullable(z.array(z.string().check(z.trim(), z.maxLength(120))))),
  brand: optionalText(120),
  unit: z.optional(z.nullable(AiUnit)),
  unit_count: z.optional(z.nullable(z.number())),
  grams: z.number(),
  confidence: AiConfidence,
});
export type RecipeToolItem = z.infer<typeof RecipeToolItem>;

/**
 * What Claude returns. `servings` is checked loosely here (sanitised by the server: rounded,
 * 1–50, null = not stated). Unknown fields – nutrition values included – are dropped.
 */
export const RecipeToolInput = z.object({
  title: optionalText(200),
  servings: z.optional(z.nullable(z.number())),
  items: z.array(RecipeToolItem).check(z.maxLength(RECIPE_ITEMS_MAX)),
  note: optionalText(1000),
  no_recipe_reason: optionalText(1000),
});
export type RecipeToolInput = z.infer<typeof RecipeToolInput>;

const Macros = z.object({
  kcal: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
});

export const RecipeParseResult = z.object({
  aiRequestId: z.string(),
  /** The recipe's title, if the text had one (a suggestion for the saved meal's name). */
  title: z.nullable(z.string()),
  /** Servings (1–50). When the recipe doesn't say, 4 and `servingsStated: false`. */
  servings: z.number(),
  servingsStated: z.boolean(),
  /** Ingredients for the WHOLE recipe, matched like an AI logging. */
  items: z.array(ParseItem),
  skipped: z.array(SkippedItem),
  /** Sum of the matched ingredients ÷ servings (computed on the server from `foods`). */
  perServing: Macros,
  note: z.optional(z.string()),
  /** Set when the text was not a recipe; items is then empty. */
  noRecipeReason: z.optional(z.string()),
});
export type RecipeParseResult = z.infer<typeof RecipeParseResult>;

/** One ingredient to save: amounts for the WHOLE recipe (the server divides by servings). */
export const RecipeSaveItem = z.object({
  foodId: z.string().check(z.uuid()),
  grams: z.number().check(z.gt(0), z.maximum(RECIPE_GRAMS_MAX)),
});
export type RecipeSaveItem = z.infer<typeof RecipeSaveItem>;

/**
 * POST /api/recipes: save the reviewed recipe as a saved meal. The server divides each amount
 * by `servings` and computes the nutrition from `foods` – the client never sends numbers
 * other than grams.
 */
export const RecipeSaveInput = z.object({
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(SAVED_MEAL_NAME_MAX)),
  servings: z.number().check(z.int(), z.minimum(1), z.maximum(RECIPE_SERVINGS_MAX)),
  items: z.array(RecipeSaveItem).check(z.minLength(1), z.maxLength(RECIPE_ITEMS_MAX)),
});
export type RecipeSaveInput = z.infer<typeof RecipeSaveInput>;

/** The default when the recipe does not say how many it serves. */
export const RECIPE_DEFAULT_SERVINGS = 4;

/** Claude's servings, sanitised: whole number 1–50, or null when missing/unbelievable. */
export function recipeServings(raw: number | null | undefined): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const n = Math.round(raw);
  return n >= 1 && n <= RECIPE_SERVINGS_MAX ? n : null;
}

/** Amount for one serving, rounded to 0.1 g and never below RECIPE_SERVING_GRAMS_MIN. */
export function gramsPerServing(totalGrams: number, servings: number): number {
  const g = Math.round((totalGrams / servings) * 10) / 10;
  return Math.max(RECIPE_SERVING_GRAMS_MIN, g);
}
