import { Router } from 'express';
import { type FoodSearchResponse, FoodSearchQuery, apiError } from '@mundfuld/shared';
import * as z from 'zod/mini';
import { userIdOf } from '../middleware/require-auth.js';
import {
  addFavorite,
  foodDetail,
  listFavorites,
  recentFoods,
  removeFavorite,
} from '../services/diary.js';
import { type AppDb, searchFoods } from '../services/food-search.js';
import { handleDiaryError } from './diary.js';

const Uuid = z.string().check(z.uuid());

/** Mounted behind requireAuth at /api/foods. */
export function foodsRouter(getDb: () => AppDb): Router {
  const router = Router();

  router.get('/search', async (req, res) => {
    const parsed = FoodSearchQuery.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json(apiError('BAD_REQUEST', 'Skriv mellem 1 og 100 tegn for at søge.'));
      return;
    }
    const items = await searchFoods(getDb(), parsed.data.q, parsed.data.limit);
    const body: FoodSearchResponse = { items };
    res.json(body);
  });

  router.get('/recent', async (_req, res) => {
    const body: FoodSearchResponse = { items: await recentFoods(getDb(), userIdOf(res.locals)) };
    res.json(body);
  });

  router.get('/:id', async (req, res) => {
    const id = Uuid.safeParse(req.params.id);
    if (!id.success) {
      res.status(404).json(apiError('NOT_FOUND', 'Varen findes ikke.'));
      return;
    }
    try {
      res.json(await foodDetail(getDb(), userIdOf(res.locals), id.data));
    } catch (err) {
      handleDiaryError(res, err);
    }
  });

  return router;
}

/** Mounted behind requireAuth at /api/favorites. */
export function favoritesRouter(getDb: () => AppDb): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const body: FoodSearchResponse = { items: await listFavorites(getDb(), userIdOf(res.locals)) };
    res.json(body);
  });

  router.post('/', async (req, res) => {
    const id = Uuid.safeParse((req.body as { foodId?: unknown } | undefined)?.foodId);
    if (!id.success) {
      res.status(400).json(apiError('VALIDATION_FAILED', 'Vælg en vare.'));
      return;
    }
    try {
      await addFavorite(getDb(), userIdOf(res.locals), id.data);
      res.status(204).end();
    } catch (err) {
      handleDiaryError(res, err);
    }
  });

  router.delete('/:foodId', async (req, res) => {
    const id = Uuid.safeParse(req.params.foodId);
    if (id.success) await removeFavorite(getDb(), userIdOf(res.locals), id.data);
    res.status(204).end();
  });

  return router;
}
