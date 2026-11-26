import { type RequestHandler, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ParseRequest, apiError } from '@mundfuld/shared';
import { userIdOf } from '../middleware/require-auth.js';
import type { FoodParser } from '../services/claude.js';
import type { AppDb } from '../services/food-search.js';
import { LogError, parseLog } from '../services/log-parse.js';

/** Burst limit on /api/log per user (SPEC.md 11); the daily limit is counted in the database. */
export const DEFAULT_LOG_PER_MINUTE = 10;

const FIELD_MESSAGES: Record<string, string> = {
  text: 'Skriv hvad du har spist (højst 1.000 tegn).',
  localTime: 'Ugyldigt tidspunkt.',
  meal: 'Ugyldigt måltid.',
};
const GENERIC_INVALID = 'Tjek dine oplysninger – noget er ikke udfyldt korrekt.';

/** The Danish message for the first failing field of a parse request. */
export function parseRequestErrorMessage(body: unknown): string {
  // A missing or non-object body fails on `text` first – that's what the user has to fix.
  if (typeof body !== 'object' || body === null) return FIELD_MESSAGES['text'] as string;
  const result = ParseRequest.safeParse(body);
  if (result.success) return GENERIC_INVALID;
  const field = result.error.issues[0]?.path[0];
  return (typeof field === 'string' && FIELD_MESSAGES[field]) || GENERIC_INVALID;
}

/**
 * In-memory burst limiter keyed by the session's user id (requireAuth runs first). On Vercel the
 * memory is per instance, so this only dampens bursts; the real limit is the database reservation
 * in parseLog().
 */
function perMinuteLimiter(limit: number): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (_req, res) => userIdOf(res.locals),
    handler: (_req, res) => {
      res
        .status(429)
        .json(
          apiError(
            'RATE_LIMITED',
            'Du har sendt mange forespørgsler på kort tid. Vent et minut, og prøv igen.',
          ),
        );
    },
  });
}

/**
 * Mounted behind requireAuth at /api/log. M4 accepts JSON text; M5/M6 add a multipart
 * branch (audio/image) in front of the same parseLog() pipeline.
 */
export function logRouter(
  getDb: () => AppDb,
  getParser: () => FoodParser,
  limits: { daily: number; perMinute?: number },
): Router {
  const router = Router();
  router.use(perMinuteLimiter(limits.perMinute ?? DEFAULT_LOG_PER_MINUTE));

  router.post('/parse', async (req, res) => {
    const input = ParseRequest.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(apiError('VALIDATION_FAILED', parseRequestErrorMessage(req.body)));
      return;
    }
    try {
      res.json(
        await parseLog(
          { db: getDb(), parser: getParser(), dailyLimit: limits.daily },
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
