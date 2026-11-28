import { Router } from 'express';
import { DietGuidelinesQuery, apiError } from '@mundfuld/shared';
import { userIdOf } from '../middleware/require-auth.js';
import { userHasBeta } from '../services/beta.js';
import { dietGuidelinesWeek } from '../services/diet-guidelines.js';
import type { AppDb } from '../services/food-search.js';

/**
 * Mounted behind requireAuth at /api/diet-guidelines (beta "dietGuidelines", TODO 8.4).
 * GET /?week=YYYY-MM-DD → DietGuidelinesWeek for Monday–Sunday around that date.
 * Computed from diary snapshots (grams) and FCDB food groups; no external calls.
 */
export function dietGuidelinesRouter(getDb: () => AppDb): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const q = DietGuidelinesQuery.safeParse(req.query);
    if (!q.success) {
      res.status(400).json(apiError('VALIDATION_FAILED', 'Tjek datoen.'));
      return;
    }
    const db = getDb();
    const userId = userIdOf(res.locals);
    if (!(await userHasBeta(db, userId, 'dietGuidelines'))) {
      res
        .status(403)
        .json(apiError('FORBIDDEN', 'Slå “Ugen og kostrådene” til under Beta-features.'));
      return;
    }
    res.json(await dietGuidelinesWeek(db, userId, q.data.week));
  });

  return router;
}
