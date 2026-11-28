import { type Response, Router } from 'express';
import {
  type FoodSearchResponse,
  FoodSearchQuery,
  type FoodSourceInfo,
  OffSearchQuery,
  RecentFoodsQuery,
  type RecentFoodsResponse,
  apiError,
  normalizeBarcode,
} from '@mundfuld/shared';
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
import { foodSourceInfo } from '../services/food-source.js';
import { type OffClient, OffError } from '../services/off.js';
import { lookupBarcode, searchOff } from '../services/off-cache.js';
import { handleDiaryError } from './diary.js';

/** OFF_BUSY (our bucket, or OFF said 429/503) → 503; OFF down/timeout → 502. No retries. */
function handleOffError(res: Response, err: unknown): void {
  if (err instanceof OffError) {
    if (err.code === 'OFF_BUSY') res.setHeader('Retry-After', '30');
    res.status(err.code === 'OFF_BUSY' ? 503 : 502).json(apiError(err.code, err.message));
    return;
  }
  throw err;
}

const Uuid = z.string().check(z.uuid());

/** Mounted behind requireAuth at /api/foods. */
export function foodsRouter(getDb: () => AppDb, getOff: () => OffClient): Router {
  const router = Router();

  /** "Søg også i Open Food Facts" – only on a button press, never live (OFF: 10 searches/min/IP). */
  router.get('/search/off', async (req, res) => {
    const parsed = OffSearchQuery.safeParse(req.query);
    if (!parsed.success) {
      res
        .status(400)
        .json(apiError('BAD_REQUEST', 'Skriv mindst 2 tegn for at søge i Open Food Facts.'));
      return;
    }
    try {
      const body: FoodSearchResponse = { items: await searchOff(getDb(), getOff(), parsed.data.q) };
      res.json(body);
    } catch (err) {
      handleOffError(res, err);
    }
  });

  /** Barcode lookup (F7): cache in foods first, then Open Food Facts. */
  router.get('/barcode/:ean', async (req, res) => {
    const code = normalizeBarcode(req.params.ean);
    if (!code) {
      res
        .status(400)
        .json(apiError('INVALID_BARCODE', 'Stregkoden er ikke gyldig. Tjek tallene og prøv igen.'));
      return;
    }
    try {
      const product = await lookupBarcode(getDb(), getOff(), userIdOf(res.locals), code);
      if (!product) {
        res.status(404).json(apiError('NOT_FOUND', 'Produktet findes ikke i Open Food Facts.'));
        return;
      }
      res.json(product);
    } catch (err) {
      handleOffError(res, err);
    }
  });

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

  /** Beta "canteen": ?placeId= puts the foods logged at that place first. */
  router.get('/recent', async (req, res) => {
    const q = RecentFoodsQuery.safeParse(req.query);
    const placeId = q.success ? q.data.placeId : undefined;
    const body: RecentFoodsResponse = await recentFoods(getDb(), userIdOf(res.locals), {
      ...(placeId ? { placeId } : {}),
    });
    res.json(body);
  });

  /** Beta "sources": where the numbers come from (FCDB FoodID/food group, or OFF barcode). */
  router.get('/:id/source', async (req, res) => {
    const id = Uuid.safeParse(req.params.id);
    if (!id.success) {
      res.status(404).json(apiError('NOT_FOUND', 'Varen findes ikke.'));
      return;
    }
    try {
      const body: FoodSourceInfo = await foodSourceInfo(getDb(), id.data);
      res.json(body);
    } catch (err) {
      handleDiaryError(res, err);
    }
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
