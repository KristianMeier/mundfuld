import { type Response, Router } from 'express';
import { NewPlaceInput, type PlacesResponse, apiError } from '@mundfuld/shared';
import * as z from 'zod/mini';
import { userIdOf } from '../middleware/require-auth.js';
import type { AppDb } from '../services/food-search.js';
import {
  PLACE_MESSAGES,
  PlaceError,
  createPlace,
  deletePlace,
  listPlaces,
  requireCanteen,
} from '../services/places.js';

const Uuid = z.string().check(z.uuid());

function sendError(res: Response, err: unknown): void {
  if (err instanceof PlaceError) {
    res.status(err.status).json(apiError(err.code, err.message));
    return;
  }
  throw err;
}

/**
 * Mounted behind requireAuth at /api/places (beta "canteen", TODO 8.8). Listing works without
 * the switch (an empty list for most users); creating and deleting need it.
 */
export function placesRouter(getDb: () => AppDb): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const body: PlacesResponse = { places: await listPlaces(getDb(), userIdOf(res.locals)) };
    res.json(body);
  });

  router.post('/', async (req, res) => {
    const input = NewPlaceInput.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(apiError('VALIDATION_FAILED', PLACE_MESSAGES.invalid));
      return;
    }
    try {
      const db = getDb();
      const userId = userIdOf(res.locals);
      await requireCanteen(db, userId);
      const { place, created } = await createPlace(db, userId, input.data.name);
      res.status(created ? 201 : 200).json(place);
    } catch (err) {
      sendError(res, err);
    }
  });

  router.delete('/:id', async (req, res) => {
    const id = Uuid.safeParse(req.params.id);
    if (!id.success) {
      res.status(404).json(apiError('NOT_FOUND', PLACE_MESSAGES.notFound));
      return;
    }
    try {
      const db = getDb();
      const userId = userIdOf(res.locals);
      await requireCanteen(db, userId);
      await deletePlace(db, userId, id.data);
      res.status(204).end();
    } catch (err) {
      sendError(res, err);
    }
  });

  return router;
}
