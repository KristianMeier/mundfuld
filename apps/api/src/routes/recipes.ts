import { type Response, Router } from 'express';
import { RecipeParseRequest, RecipeSaveInput, apiError } from '@mundfuld/shared';
import { isDemoOf, userIdOf } from '../middleware/require-auth.js';
import { userHasBeta } from '../services/beta.js';
import type { FoodParser } from '../services/claude.js';
import { DiaryError } from '../services/diary.js';
import type { AppDb } from '../services/food-search.js';
import { LogError } from '../services/log-parse.js';
import { RECIPES_FORBIDDEN, parseRecipe, saveRecipe } from '../services/recipes.js';
import { SavedMealError } from '../services/saved-meals.js';
import { DEFAULT_LOG_PER_MINUTE, perMinuteLimiter } from './log.js';

const PARSE_INVALID = 'Indsæt opskriften som tekst (højst 6.000 tegn).';
const SAVE_FIELD_MESSAGES: Record<string, string> = {
  name: 'Giv opskriften et navn (højst 60 tegn).',
  servings: 'Antal portioner skal være et helt tal fra 1 til 50.',
  items: 'Opskriften skal have mindst én vare med en mængde (højst 5 kg pr. vare).',
};
const GENERIC_INVALID = 'Tjek dine oplysninger – noget er ikke udfyldt korrekt.';

function sendError(res: Response, err: unknown): void {
  if (err instanceof LogError || err instanceof SavedMealError || err instanceof DiaryError) {
    res.status(err.status).json(apiError(err.code, err.message));
    return;
  }
  throw err;
}

/**
 * Beta "recipes" (TODO 8.7), mounted behind requireAuth at /api/recipes. Both endpoints answer
 * 403 without the beta switch.
 * - POST /parse `{ text }` → RecipeParseResult. Counts as one AI request (reserve_ai_request).
 * - POST / `{ name, servings, items: [{ foodId, grams }] }` → the new SavedMeal (201), amounts
 *   divided by servings on the server.
 */
export function recipesRouter(
  getDb: () => AppDb,
  getParser: () => FoodParser,
  limits: { daily: number; demo?: number; perMinute?: number },
): Router {
  const router = Router();
  const limiter = perMinuteLimiter(limits.perMinute ?? DEFAULT_LOG_PER_MINUTE);

  async function allowed(res: Response): Promise<boolean> {
    if (await userHasBeta(getDb(), userIdOf(res.locals), 'recipes')) return true;
    res.status(403).json(apiError('FORBIDDEN', RECIPES_FORBIDDEN));
    return false;
  }

  router.post('/parse', limiter, async (req, res) => {
    const parsed = RecipeParseRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json(apiError('VALIDATION_FAILED', PARSE_INVALID));
      return;
    }
    if (!(await allowed(res))) return;
    try {
      const deps = {
        db: getDb(),
        parser: getParser(),
        dailyLimit: isDemoOf(res.locals) ? (limits.demo ?? limits.daily) : limits.daily,
      };
      res.json(await parseRecipe(deps, userIdOf(res.locals), parsed.data.text));
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post('/', async (req, res) => {
    const parsed = RecipeSaveInput.safeParse(req.body);
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      const message = (typeof field === 'string' && SAVE_FIELD_MESSAGES[field]) || GENERIC_INVALID;
      res.status(400).json(apiError('VALIDATION_FAILED', message));
      return;
    }
    if (!(await allowed(res))) return;
    try {
      res.status(201).json(await saveRecipe(getDb(), userIdOf(res.locals), parsed.data));
    } catch (err) {
      sendError(res, err);
    }
  });

  return router;
}
