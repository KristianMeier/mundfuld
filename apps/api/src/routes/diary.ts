import { type Response, Router } from 'express';
import {
  CopyMealInput,
  DiaryQuery,
  type EntriesResponse,
  NewEntriesInput,
  PatchEntryInput,
  apiError,
} from '@mundfuld/shared';
import * as z from 'zod/mini';
import { userIdOf } from '../middleware/require-auth.js';
import {
  DiaryError,
  addEntries,
  copyMeal,
  deleteEntry,
  getDay,
  patchEntry,
} from '../services/diary.js';
import type { AppDb } from '../services/food-search.js';

const Uuid = z.string().check(z.uuid());
const INVALID = 'Tjek dine oplysninger – noget er ikke udfyldt korrekt.';

function badRequest(res: Response): void {
  res.status(400).json(apiError('VALIDATION_FAILED', INVALID));
}

/** Turns DiaryError into a Danish 4xx; anything else goes to the error handler. */
export function handleDiaryError(res: Response, err: unknown): void {
  if (err instanceof DiaryError) {
    res.status(err.status).json(apiError(err.code, err.message));
    return;
  }
  throw err;
}

/** Mounted behind requireAuth. Every query filters on the session's user id. */
export function diaryRouter(getDb: () => AppDb): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const q = DiaryQuery.safeParse(req.query);
    if (!q.success) return badRequest(res);
    res.json(await getDay(getDb(), userIdOf(res.locals), q.data.date));
  });

  router.post('/entries', async (req, res) => {
    const input = NewEntriesInput.safeParse(req.body);
    if (!input.success) return badRequest(res);
    try {
      const body: EntriesResponse = {
        entries: await addEntries(getDb(), userIdOf(res.locals), input.data),
      };
      res.status(201).json(body);
    } catch (err) {
      handleDiaryError(res, err);
    }
  });

  router.patch('/entries/:id', async (req, res) => {
    const id = Uuid.safeParse(req.params.id);
    const patch = PatchEntryInput.safeParse(req.body);
    if (!id.success || !patch.success) return badRequest(res);
    try {
      res.json(await patchEntry(getDb(), userIdOf(res.locals), id.data, patch.data));
    } catch (err) {
      handleDiaryError(res, err);
    }
  });

  router.delete('/entries/:id', async (req, res) => {
    const id = Uuid.safeParse(req.params.id);
    if (!id.success) return badRequest(res);
    try {
      await deleteEntry(getDb(), userIdOf(res.locals), id.data);
      res.status(204).end();
    } catch (err) {
      handleDiaryError(res, err);
    }
  });

  router.post('/copy', async (req, res) => {
    const input = CopyMealInput.safeParse(req.body);
    if (!input.success) return badRequest(res);
    const body: EntriesResponse = {
      entries: await copyMeal(getDb(), userIdOf(res.locals), input.data),
    };
    res.status(201).json(body);
  });

  return router;
}
