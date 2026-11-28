import { type RequestHandler, type Response, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  AcceptSharedMealInput,
  type EntriesResponse,
  InvitationTokenInput,
  ShareMealInput,
  type SharedMealsResponse,
  apiError,
} from '@mundfuld/shared';
import * as z from 'zod/mini';
import { isDemoOf, userIdOf } from '../middleware/require-auth.js';
import { userHasBeta } from '../services/beta.js';
import { DiaryError } from '../services/diary.js';
import type { AppDb } from '../services/food-search.js';
import {
  HouseholdError,
  acceptInvitation,
  acceptShare,
  createInvitation,
  deleteShare,
  getHousehold,
  leaveHousehold,
  listIncomingShares,
  previewInvitation,
  revokeInvitation,
  shareMeal,
} from '../services/household.js';

const Uuid = z.string().check(z.uuid());

export type HouseholdLimits = {
  /** New invitation links per user per hour (default 10). */
  invitationsPerHour?: number;
  /** Invitation previews + accepts per user per hour (default 30; stops token guessing). */
  tokenChecksPerHour?: number;
  /** "Del med …" per user per hour (default 30). */
  sharesPerHour?: number;
};

function perUserPerHour(limit: number): RequestHandler {
  return rateLimit({
    windowMs: 3600_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (_req, res) => userIdOf(res.locals),
    handler: (_req, res) => {
      res
        .status(429)
        .json(apiError('RATE_LIMITED', 'Du har prøvet mange gange på kort tid. Vent lidt.'));
    },
  });
}

function sendError(res: Response, err: unknown): void {
  if (err instanceof HouseholdError || err instanceof DiaryError) {
    res.status(err.status).json(apiError(err.code, err.message));
    return;
  }
  throw err;
}

function badRequest(res: Response, message = 'Tjek dine oplysninger.'): void {
  res.status(400).json(apiError('VALIDATION_FAILED', message));
}

const DEMO_MESSAGE = 'Demo-konti kan ikke være med i en husstand. Opret en rigtig konto først.';

/** Demo users never join or invite (they are anonymous and gone after 24 h). */
const noDemo: RequestHandler = (_req, res, next) => {
  if (isDemoOf(res.locals)) {
    res.status(403).json(apiError('FORBIDDEN', DEMO_MESSAGE));
    return;
  }
  next();
};

/**
 * Mounted behind requireAuth at /api/household (beta "household", TODO 8.6). Every query is
 * scoped to the signed-in user: a user only ever sees their own household (first names),
 * their own links and the suggestions sent to them. Leaving, withdrawing a link and declining
 * a suggestion work without the beta switch, so the connection can always be removed.
 */
export function householdRouter(getDb: () => AppDb, limits: HouseholdLimits = {}): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const requireBeta: RequestHandler = async (_req, res, next) => {
    if (!(await userHasBeta(getDb(), userIdOf(res.locals), 'household'))) {
      res
        .status(403)
        .json(
          apiError(
            'FORBIDDEN',
            'Slå “Fælles aftensmad” til under Indstillinger → Beta-features først.',
          ),
        );
      return;
    }
    next();
  };

  router.get('/', async (_req, res) => {
    res.json(await getHousehold(getDb(), userIdOf(res.locals)));
  });

  router.post(
    '/invitations',
    noDemo,
    requireBeta,
    perUserPerHour(limits.invitationsPerHour ?? 10),
    async (_req, res) => {
      try {
        res.status(201).json(await createInvitation(getDb(), userIdOf(res.locals)));
      } catch (err) {
        sendError(res, err);
      }
    },
  );

  const tokenChecks = perUserPerHour(limits.tokenChecksPerHour ?? 30);

  router.post('/invitations/preview', noDemo, tokenChecks, async (req, res) => {
    const input = InvitationTokenInput.safeParse(req.body);
    if (!input.success) return badRequest(res, 'Linket er ikke gyldigt.');
    try {
      res.json(await previewInvitation(getDb(), userIdOf(res.locals), input.data.token));
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post('/invitations/accept', noDemo, tokenChecks, async (req, res) => {
    const input = InvitationTokenInput.safeParse(req.body);
    if (!input.success) return badRequest(res, 'Linket er ikke gyldigt.');
    try {
      res.json(await acceptInvitation(getDb(), userIdOf(res.locals), input.data.token));
    } catch (err) {
      sendError(res, err);
    }
  });

  router.delete('/invitations/:id', async (req, res) => {
    const id = Uuid.safeParse(req.params.id);
    if (!id.success) return badRequest(res, 'Invitationen findes ikke.');
    try {
      await revokeInvitation(getDb(), userIdOf(res.locals), id.data);
      res.status(204).end();
    } catch (err) {
      sendError(res, err);
    }
  });

  /** Leave the household (ends the connection for this user; a pair is dissolved). */
  router.delete('/membership', async (_req, res) => {
    try {
      await leaveHousehold(getDb(), userIdOf(res.locals));
      res.status(204).end();
    } catch (err) {
      sendError(res, err);
    }
  });

  router.get('/shares', async (_req, res) => {
    const body: SharedMealsResponse = {
      suggestions: await listIncomingShares(getDb(), userIdOf(res.locals)),
    };
    res.json(body);
  });

  router.post(
    '/shares',
    noDemo,
    requireBeta,
    perUserPerHour(limits.sharesPerHour ?? 30),
    async (req, res) => {
      const input = ShareMealInput.safeParse(req.body);
      if (!input.success) return badRequest(res, 'Vælg, hvem måltidet skal deles med.');
      try {
        res.status(201).json(await shareMeal(getDb(), userIdOf(res.locals), input.data));
      } catch (err) {
        sendError(res, err);
      }
    },
  );

  router.post('/shares/:id/accept', async (req, res) => {
    const id = Uuid.safeParse(req.params.id);
    const input = AcceptSharedMealInput.safeParse(req.body);
    if (!id.success || !input.success) return badRequest(res, 'Tjek mængderne.');
    try {
      const body: EntriesResponse = {
        entries: await acceptShare(getDb(), userIdOf(res.locals), id.data, input.data),
      };
      res.status(201).json(body);
    } catch (err) {
      sendError(res, err);
    }
  });

  router.delete('/shares/:id', async (req, res) => {
    const id = Uuid.safeParse(req.params.id);
    if (!id.success) return badRequest(res, 'Forslaget findes ikke længere.');
    try {
      await deleteShare(getDb(), userIdOf(res.locals), id.data);
      res.status(204).end();
    } catch (err) {
      sendError(res, err);
    }
  });

  return router;
}
