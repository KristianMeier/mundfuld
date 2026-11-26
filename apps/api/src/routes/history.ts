import { Router } from 'express';
import { HISTORY_MAX_DAYS, HistoryQuery, apiError } from '@mundfuld/shared';
import { userIdOf } from '../middleware/require-auth.js';
import type { AppDb } from '../services/food-search.js';
import { getHistory } from '../services/history.js';

/** Mounted behind requireAuth. GET /api/history?from=YYYY-MM-DD&to=YYYY-MM-DD (SPEC.md F10). */
export function historyRouter(getDb: () => AppDb): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const q = HistoryQuery.safeParse(req.query);
    if (!q.success) {
      res
        .status(400)
        .json(
          apiError(
            'VALIDATION_FAILED',
            `Vælg et gyldigt interval: fra-dato før til-dato og højst ${HISTORY_MAX_DAYS} dage.`,
          ),
        );
      return;
    }
    res.json(await getHistory(getDb(), userIdOf(res.locals), q.data.from, q.data.to));
  });

  return router;
}
