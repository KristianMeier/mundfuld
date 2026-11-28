import { inArray } from 'drizzle-orm';
import {
  RECIPE_DEFAULT_SERVINGS,
  RECIPE_GRAMS_MAX,
  RECIPE_GRAMS_MIN,
  type RecipeParseResult,
  type RecipeSaveInput,
  type RecipeToolInput,
  type SavedMeal,
  type SkippedItem,
  gramsPerServing,
  hasCompleteNutrition,
  recipeServings,
  round1,
  sumMacros,
} from '@mundfuld/shared';
import { foods } from '../db/schema.js';
import { AiError, type RecipeCallResult } from './claude.js';
import { DiaryError } from './diary.js';
import type { AppDb } from './food-search.js';
import { matchItems } from './food-match.js';
import {
  AI_ERRORS,
  LogError,
  type ParseDeps,
  completeRequest,
  rateLimitMessage,
  reserveAiRequest,
} from './log-parse.js';
import { insertSavedMeal } from './saved-meals.js';

/**
 * Beta "recipes" (TODO 8.7): reserve an AI request → Claude (ingredients, amounts, servings –
 * never nutrition) → validate → the same matching as POST /api/log/parse → update ai_requests.
 * Saving divides the reviewed amounts by the servings and stores them as a saved meal.
 */

export const RECIPES_FORBIDDEN = 'Slå “Opskrift → portion” til under Beta-features.';

const NOT_SUPPORTED = 'Opskrifter er ikke tilgængelige lige nu. Prøv igen senere.';
const NO_RECIPE = 'Vi kunne ikke finde nogen ingredienser i teksten.';

/** The same failures as a parse, worded for a recipe. */
const RECIPE_AI_MESSAGES: Record<AiError['code'], string> = {
  AI_TIMEOUT: 'Det tog for lang tid at læse opskriften. Prøv igen.',
  AI_FAILED: 'Vi kunne ikke læse opskriften lige nu. Prøv igen.',
  AI_BAD_OUTPUT: 'Vi kunne ikke læse opskriften lige nu. Prøv igen.',
};

/**
 * Validated Claude output → matched ingredients (amounts for the whole recipe), servings and
 * nutrition per serving. Shared by the route and evals/recipes.ts.
 */
export async function matchRecipe(
  db: AppDb,
  output: RecipeToolInput,
): Promise<Omit<RecipeParseResult, 'aiRequestId'>> {
  const inRange = (g: number) =>
    Number.isFinite(g) && g >= RECIPE_GRAMS_MIN && g <= RECIPE_GRAMS_MAX;
  const skipped: SkippedItem[] = output.items
    .filter((i) => !inRange(i.grams))
    .map((i) => ({
      aiName: i.name_da,
      grams: Number.isFinite(i.grams) ? round1(i.grams) : 0,
      reason: 'grams_out_of_range' as const,
    }));
  const items = await matchItems(
    db,
    output.items.filter((i) => inRange(i.grams)),
  );
  const stated = recipeServings(output.servings);
  const servings = stated ?? RECIPE_DEFAULT_SERVINGS;
  const total = sumMacros(items.flatMap((i) => (i.match ? [i.match.computed] : [])));
  const perServing = {
    kcal: round1(total.kcal / servings),
    protein: round1(total.protein / servings),
    carbs: round1(total.carbs / servings),
    fat: round1(total.fat / servings),
  };
  const out: Omit<RecipeParseResult, 'aiRequestId'> = {
    title: output.title?.trim() || null,
    servings,
    servingsStated: stated !== null,
    items,
    skipped,
    perServing,
  };
  if (output.note) out.note = output.note;
  if (!items.length && !skipped.length) out.noRecipeReason = output.no_recipe_reason || NO_RECIPE;
  return out;
}

/** POST /api/recipes/parse. The recipe text is stored in ai_requests.transcript (30 days). */
export async function parseRecipe(
  deps: ParseDeps,
  userId: string,
  text: string,
): Promise<RecipeParseResult> {
  const parse = deps.parser.parseRecipe?.bind(deps.parser);
  if (!parse) throw new LogError(502, 'AI_FAILED', NOT_SUPPORTED);
  const aiRequestId = await reserveAiRequest(deps.db, {
    userId,
    inputModes: ['recipe', 'text'],
    transcript: text,
    model: deps.parser.model,
    limit: deps.dailyLimit,
  });
  if (!aiRequestId) throw new LogError(429, 'RATE_LIMITED', rateLimitMessage(deps.dailyLimit));

  const started = Date.now();
  let call: RecipeCallResult | undefined;
  try {
    call = await parse({ text });
    const result = await matchRecipe(deps.db, call.output);
    await completeRequest(deps.db, aiRequestId, {
      model: call.model,
      latencyMs: Date.now() - started,
      status: result.items.length ? 'ok' : 'no_items',
      inputTokens: call.inputTokens,
      outputTokens: call.outputTokens,
    });
    return { aiRequestId, ...result };
  } catch (err) {
    const usage = err instanceof AiError ? err.usage : call;
    try {
      await completeRequest(deps.db, aiRequestId, {
        ...(call ? { model: call.model } : {}),
        latencyMs: Date.now() - started,
        status: 'error',
        errorCode: err instanceof AiError ? err.code : 'INTERNAL_ERROR',
        inputTokens: usage?.inputTokens,
        outputTokens: usage?.outputTokens,
      });
    } catch (logErr) {
      console.error('Could not update ai_requests:', String(logErr));
    }
    if (err instanceof AiError) {
      throw new LogError(AI_ERRORS[err.code].status, err.code, RECIPE_AI_MESSAGES[err.code]);
    }
    throw err;
  }
}

/**
 * POST /api/recipes: saves the reviewed ingredients as a saved meal with the amounts for ONE
 * serving. Only food ids and grams come from the client; every food must exist and have
 * complete nutrition (like a diary entry), so the meal's totals are computed from `foods`.
 * Household units are not kept (¼ løg is clearer as grams).
 */
export async function saveRecipe(
  db: AppDb,
  userId: string,
  input: RecipeSaveInput,
): Promise<SavedMeal> {
  const ids = [...new Set(input.items.map((i) => i.foodId))];
  const rows = await db
    .select({
      id: foods.id,
      kcal: foods.kcal100g,
      protein: foods.protein100g,
      carbs: foods.carbs100g,
      fat: foods.fat100g,
    })
    .from(foods)
    .where(inArray(foods.id, ids));
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const id of ids) {
    const food = byId.get(id);
    if (!food) throw new DiaryError(404, 'NOT_FOUND', 'En af varerne findes ikke længere.');
    if (!hasCompleteNutrition({ ...food, fiber: null, sugar: null, salt: null })) {
      throw new DiaryError(
        400,
        'INCOMPLETE_NUTRITION',
        'En af varerne mangler næringsværdier og kan ikke gemmes.',
      );
    }
  }
  return insertSavedMeal(
    db,
    userId,
    input.name,
    input.items.map((i) => ({
      foodId: i.foodId,
      grams: gramsPerServing(i.grams, input.servings),
      unit: null,
      unitCount: null,
    })),
  );
}
