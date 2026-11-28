import { eq } from 'drizzle-orm';
import { Router } from 'express';
import {
  GoalsInput,
  type Profile,
  ProfilePatchInput,
  type ProfileResponse,
  apiError,
  knownBetaFeatures,
} from '@mundfuld/shared';
import { profiles } from '../db/schema.js';
import { userIdOf } from '../middleware/require-auth.js';
import type { AppDb } from '../services/food-search.js';

export async function loadProfile(db: AppDb, userId: string): Promise<Profile | null> {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  if (!row) return null;
  return {
    kcalTarget: row.kcalTarget,
    proteinGTarget: row.proteinGTarget,
    autoSendTranscript: row.autoSendTranscript,
    betaFeatures: knownBetaFeatures(row.betaFeatures),
  };
}

/** Mounted behind requireAuth. Mundfuld only stores optional, user-chosen targets. */
export function profileRouter(getDb: () => AppDb): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const body: ProfileResponse = { profile: await loadProfile(getDb(), userIdOf(res.locals)) };
    res.json(body);
  });

  /** Saves (or skips) the daily targets. Creating the row marks onboarding as done. */
  router.put('/', async (req, res) => {
    const parsed = GoalsInput.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          apiError(
            'VALIDATION_FAILED',
            'Kaloriemålet skal være mellem 1.200 og 6.000 kcal, og proteinmålet mellem 20 og 400 g.',
          ),
        );
      return;
    }
    const userId = userIdOf(res.locals);
    const db = getDb();
    await db
      .insert(profiles)
      .values({ userId, ...parsed.data })
      .onConflictDoUpdate({ target: profiles.userId, set: parsed.data });
    const body: ProfileResponse = { profile: await loadProfile(db, userId) };
    res.json(body);
  });

  /**
   * Changes single settings (F11: "Send automatisk", beta features). Without a profile row,
   * targets stay null. `betaFeatures` replaces the whole list.
   */
  router.patch('/', async (req, res) => {
    const parsed = ProfilePatchInput.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json(apiError('VALIDATION_FAILED', 'Indstillingen kunne ikke gemmes.'));
      return;
    }
    const userId = userIdOf(res.locals);
    const db = getDb();
    const set: Partial<typeof profiles.$inferInsert> = {};
    if (parsed.data.autoSendTranscript !== undefined) {
      set.autoSendTranscript = parsed.data.autoSendTranscript;
    }
    if (parsed.data.betaFeatures !== undefined) {
      set.betaFeatures = knownBetaFeatures(parsed.data.betaFeatures);
    }
    await db
      .insert(profiles)
      .values({ userId, kcalTarget: null, proteinGTarget: null, ...set })
      .onConflictDoUpdate({ target: profiles.userId, set });
    const body: ProfileResponse = { profile: await loadProfile(db, userId) };
    res.json(body);
  });

  return router;
}
