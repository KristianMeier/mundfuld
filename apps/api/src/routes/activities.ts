import { type Response, Router } from 'express';
import { ActivitiesQuery, NewActivitiesInput, apiError } from '@mundfuld/shared';
import * as z from 'zod/mini';
import { userIdOf } from '../middleware/require-auth.js';
import {
  ActivityError,
  addActivities,
  deleteActivity,
  listActivities,
} from '../services/activities.js';
import type { AppDb } from '../services/food-search.js';

const Uuid = z.string().check(z.uuid());

function sendError(res: Response, err: unknown): void {
  if (err instanceof ActivityError) {
    res.status(err.status).json(apiError(err.code, err.message));
    return;
  }
  throw err;
}

function badRequest(res: Response, message = 'Aktiviteten kunne ikke læses.'): void {
  res.status(400).json(apiError('VALIDATION_FAILED', message));
}

/**
 * Mounted behind requireAuth at /api/activities (beta "garmin", SPEC.md 15.1). The device
 * parses the .FIT file; this API only ever receives the summary (date, start, sport,
 * duration, kcal).
 */
export function activitiesRouter(getDb: () => AppDb): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const q = ActivitiesQuery.safeParse(req.query);
    if (!q.success) return badRequest(res, 'Tjek datoen.');
    res.json(await listActivities(getDb(), userIdOf(res.locals), q.data.date));
  });

  router.post('/', async (req, res) => {
    const input = NewActivitiesInput.safeParse(req.body);
    if (!input.success) return badRequest(res);
    try {
      res
        .status(201)
        .json(await addActivities(getDb(), userIdOf(res.locals), input.data.activities));
    } catch (err) {
      sendError(res, err);
    }
  });

  router.delete('/:id', async (req, res) => {
    const id = Uuid.safeParse(req.params.id);
    if (!id.success) return badRequest(res, 'Aktiviteten findes ikke.');
    try {
      await deleteActivity(getDb(), userIdOf(res.locals), id.data);
      res.status(204).end();
    } catch (err) {
      sendError(res, err);
    }
  });

  return router;
}
