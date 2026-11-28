import { timingSafeEqual } from 'node:crypto';
import { type RequestHandler, Router } from 'express';
import { apiError } from '@mundfuld/shared';
import type { AppDb } from '../services/food-search.js';
import { purgeExpiredHouseholdData } from '../services/household.js';
import { deleteExpiredDemoUsers, purgeOldTranscripts } from '../services/retention.js';

/**
 * Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` (GET). Without a configured secret
 * every request is refused, so the endpoints are never open by accident.
 */
export function requireCronSecret(getSecret: () => string | undefined): RequestHandler {
  return (req, res, next) => {
    const secret = getSecret();
    const header = req.get('authorization') ?? '';
    const expected = Buffer.from(`Bearer ${secret ?? ''}`);
    const given = Buffer.from(header);
    if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
      res.status(401).json(apiError('UNAUTHORIZED', 'Unauthorized'));
      return;
    }
    next();
  };
}

/** Mounted at /api/cron (see vercel.json "crons"). Both jobs are idempotent. */
export function cronRouter(getDb: () => AppDb, getSecret: () => string | undefined): Router {
  const router = Router();
  router.use(requireCronSecret(getSecret));
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/demo-cleanup', async (_req, res) => {
    res.json({ deletedDemoUsers: await deleteExpiredDemoUsers(getDb()) });
  });

  router.get('/transcript-cleanup', async (_req, res) => {
    // Daily retention job: AI transcripts after 30 days, expired household links/suggestions.
    const clearedTranscripts = await purgeOldTranscripts(getDb());
    res.json({ clearedTranscripts, ...(await purgeExpiredHouseholdData(getDb())) });
  });

  return router;
}
