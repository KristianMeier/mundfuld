import { type Response, Router } from 'express';
import {
  type EntriesResponse,
  LogSavedMealInput,
  NewSavedMealInput,
  type SavedMealsResponse,
  apiError,
} from '@mundfuld/shared';
import * as z from 'zod/mini';
import { userIdOf } from '../middleware/require-auth.js';
import { DiaryError } from '../services/diary.js';
import type { AppDb } from '../services/food-search.js';
import {
  SavedMealError,
  createSavedMeal,
  deleteSavedMeal,
  listSavedMeals,
  logSavedMeal,
} from '../services/saved-meals.js';

const Uuid = z.string().check(z.uuid());

function sendError(res: Response, err: unknown): void {
  if (err instanceof SavedMealError || err instanceof DiaryError) {
    res.status(err.status).json(apiError(err.code, err.message));
    return;
  }
  throw err;
}

function badRequest(
  res: Response,
  message = 'Tjek dine oplysninger – noget er ikke udfyldt korrekt.',
) {
  res.status(400).json(apiError('VALIDATION_FAILED', message));
}

/** Mounted behind requireAuth at /api/saved-meals (SPEC.md F8 "Gemte måltider"). */
export function savedMealsRouter(getDb: () => AppDb): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const body: SavedMealsResponse = { meals: await listSavedMeals(getDb(), userIdOf(res.locals)) };
    res.json(body);
  });

  router.post('/', async (req, res) => {
    const input = NewSavedMealInput.safeParse(req.body);
    if (!input.success) return badRequest(res, 'Giv måltidet et navn (højst 60 tegn).');
    try {
      res.status(201).json(await createSavedMeal(getDb(), userIdOf(res.locals), input.data));
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post('/:id/log', async (req, res) => {
    const id = Uuid.safeParse(req.params.id);
    const input = LogSavedMealInput.safeParse(req.body);
    if (!id.success || !input.success) return badRequest(res);
    try {
      const body: EntriesResponse = {
        entries: await logSavedMeal(getDb(), userIdOf(res.locals), id.data, input.data),
      };
      res.status(201).json(body);
    } catch (err) {
      sendError(res, err);
    }
  });

  router.delete('/:id', async (req, res) => {
    const id = Uuid.safeParse(req.params.id);
    if (!id.success) return badRequest(res);
    try {
      await deleteSavedMeal(getDb(), userIdOf(res.locals), id.data);
      res.status(204).end();
    } catch (err) {
      sendError(res, err);
    }
  });

  return router;
}
