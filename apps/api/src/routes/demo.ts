import { type RequestHandler, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { fromNodeHeaders } from 'better-auth/node';
import { DemoStartInput, type DemoStartResponse, apiError } from '@mundfuld/shared';
import type { Auth } from '../auth.js';
import { DemoError, startDemo } from '../services/demo.js';
import type { AppDb } from '../services/food-search.js';

/** Demo starts per IP per hour (in memory per instance; the database has a global brake too). */
export const DEFAULT_DEMO_PER_IP_PER_HOUR = 5;

function perIpLimiter(limit: number): RequestHandler {
  return rateLimit({
    windowMs: 60 * 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res
        .status(429)
        .json(
          apiError(
            'RATE_LIMITED',
            'Du har startet demoen mange gange. Vent lidt, og prøv igen – eller opret en konto.',
          ),
        );
    },
  });
}

/** Public: POST /api/demo/start creates a fresh demo user + session (SPEC.md F12). */
export function demoRouter(
  getDb: () => AppDb,
  getAuth: () => Auth,
  opts: { perIpPerHour?: number; maxPerHour?: number } = {},
): Router {
  const router = Router();
  router.post(
    '/start',
    perIpLimiter(opts.perIpPerHour ?? DEFAULT_DEMO_PER_IP_PER_HOUR),
    async (req, res) => {
      const input = DemoStartInput.safeParse(req.body ?? {});
      const localDate =
        input.success && input.data.localDate && !Number.isNaN(Date.parse(input.data.localDate))
          ? input.data.localDate
          : new Date().toISOString().slice(0, 10);
      try {
        const demo = await startDemo(getDb(), getAuth(), {
          localDate,
          headers: fromNodeHeaders(req.headers),
          ...(opts.maxPerHour ? { maxPerHour: opts.maxPerHour } : {}),
        });
        if (demo.cookies.length > 0) res.append('Set-Cookie', demo.cookies);
        res.set('Cache-Control', 'no-store');
        const body: DemoStartResponse = {
          user: { id: demo.userId, name: 'Demo' },
          expiresAt: demo.expiresAt.toISOString(),
          entries: demo.entries,
        };
        res.status(201).json(body);
      } catch (err) {
        if (err instanceof DemoError) {
          res.status(err.status).json(apiError(err.code, err.message));
          return;
        }
        throw err;
      }
    },
  );
  return router;
}
