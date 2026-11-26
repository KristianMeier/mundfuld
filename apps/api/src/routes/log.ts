import { Router } from 'express';
import { ParseRequest, apiError } from '@mundfuld/shared';
import { userIdOf } from '../middleware/require-auth.js';
import type { FoodParser } from '../services/claude.js';
import type { AppDb } from '../services/food-search.js';
import { LogError, parseLog } from '../services/log-parse.js';

/**
 * Mounted behind requireAuth at /api/log. M4 accepts JSON text; M5/M6 add a multipart
 * branch (audio/image) in front of the same parseLog() pipeline.
 */
export function logRouter(
  getDb: () => AppDb,
  getParser: () => FoodParser,
  dailyLimit: number,
): Router {
  const router = Router();

  router.post('/parse', async (req, res) => {
    const input = ParseRequest.safeParse(req.body);
    if (!input.success) {
      res
        .status(400)
        .json(apiError('VALIDATION_FAILED', 'Skriv hvad du har spist (højst 1.000 tegn).'));
      return;
    }
    try {
      res.json(
        await parseLog(
          { db: getDb(), parser: getParser(), dailyLimit },
          userIdOf(res.locals),
          input.data,
        ),
      );
    } catch (err) {
      if (err instanceof LogError) {
        res.status(err.status).json(apiError(err.code, err.message));
        return;
      }
      throw err;
    }
  });

  return router;
}
