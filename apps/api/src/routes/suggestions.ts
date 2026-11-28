import { Router } from 'express';
import { type ProteinSuggestions, ProteinSuggestionsQuery, apiError } from '@mundfuld/shared';
import { userIdOf } from '../middleware/require-auth.js';
import { userHasBeta } from '../services/beta.js';
import type { AppDb } from '../services/food-search.js';
import { proteinSuggestions } from '../services/suggestions.js';

/**
 * Mounted behind requireAuth at /api/suggestions (beta "whatsMissing", TODO 8.10).
 * GET /protein?date= → ProteinSuggestions. Free: computed from FCDB, no Claude call.
 */
export function suggestionsRouter(getDb: () => AppDb): Router {
  const router = Router();

  router.get('/protein', async (req, res) => {
    const q = ProteinSuggestionsQuery.safeParse(req.query);
    if (!q.success) {
      res.status(400).json(apiError('VALIDATION_FAILED', 'Tjek datoen.'));
      return;
    }
    const db = getDb();
    const userId = userIdOf(res.locals);
    if (!(await userHasBeta(db, userId, 'whatsMissing'))) {
      res
        .status(403)
        .json(apiError('FORBIDDEN', 'Slå “Hvad mangler jeg i dag?” til under Beta-features.'));
      return;
    }
    const body: ProteinSuggestions = await proteinSuggestions(db, userId, q.data.date);
    res.json(body);
  });

  return router;
}
