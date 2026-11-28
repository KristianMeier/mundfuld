import { Router } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { eq, sql } from 'drizzle-orm';
import {
  ConsentInput,
  DeleteAccountInput,
  IsoDate,
  apiError,
  exportFileName,
} from '@mundfuld/shared';
import type { Auth } from '../auth.js';
import { users } from '../db/schema.js';
import { requireConsent, userIdOf } from '../middleware/require-auth.js';
import { deleteUserData, exportUserData, listDataSources } from '../services/account.js';
import type { AppDb } from '../services/food-search.js';

/**
 * Mounted behind requireAuth with `allowWithoutConsent`: export, delete and consent work for a
 * Google/Apple user who has not accepted yet (they may want to leave instead); the rest
 * checks consent itself. The user's own account: export, delete, data sources (F11).
 */
export function meRouter(getDb: () => AppDb, getAuth: () => Auth): Router {
  const router = Router();

  /** JSON download of everything about the user. ?dato= (local date) names the file. */
  router.get('/export', async (req, res) => {
    const data = await exportUserData(getDb(), userIdOf(res.locals));
    if (!data) {
      res.status(404).json(apiError('NOT_FOUND', 'Kontoen findes ikke.'));
      return;
    }
    const localDate = IsoDate.safeParse(req.query['dato']);
    const name = exportFileName(localDate.success ? localDate.data : data.exportedAt.slice(0, 10));
    res.set('Cache-Control', 'no-store');
    res.attachment(name);
    res.json(data);
  });

  router.get('/sources', requireConsent, async (_req, res) => {
    res.json(await listDataSources(getDb()));
  });

  /**
   * Consent for users created through Google or Apple (they never saw the sign-up form).
   * Body { healthDataConsent: true, isAdult: true }. Existing timestamps are kept.
   */
  router.post('/consent', async (req, res) => {
    if (!ConsentInput.safeParse(req.body).success) {
      res
        .status(400)
        .json(
          apiError(
            'VALIDATION_FAILED',
            'Sæt kryds i begge felter: samtykke og at du er mindst 18 år.',
          ),
        );
      return;
    }
    await getDb()
      .update(users)
      .set({
        healthDataConsentAt: sql`coalesce(${users.healthDataConsentAt}, now())`,
        adultConfirmedAt: sql`coalesce(${users.adultConfirmedAt}, now())`,
      })
      .where(eq(users.id, userIdOf(res.locals)));
    res.set('Cache-Control', 'no-store');
    res.status(204).end();
  });

  /**
   * Deletes the account and all data. Body must be { confirm: "SLET" }.
   * Deletes first (cascades remove sessions too), then lets Better Auth expire its cookies.
   */
  router.delete('/', async (req, res) => {
    if (!DeleteAccountInput.safeParse(req.body).success) {
      res
        .status(400)
        .json(
          apiError('VALIDATION_FAILED', 'Skriv SLET for at bekræfte, at kontoen skal slettes.'),
        );
      return;
    }
    const userId = userIdOf(res.locals);
    await deleteUserData(getDb(), userId);

    // The session row is already gone; signOut only expires the cookies on the response.
    const { headers } = await getAuth().api.signOut({
      headers: fromNodeHeaders(req.headers),
      returnHeaders: true,
    });
    const cookies = headers.getSetCookie();
    if (cookies.length > 0) res.append('Set-Cookie', cookies);
    res.set('Cache-Control', 'no-store');
    res.status(204).end();
  });

  return router;
}
