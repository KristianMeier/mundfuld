import { desc, eq } from 'drizzle-orm';
import { Router } from 'express';
import {
  GoalInputSchema,
  type GoalResultSchema,
  type Profile,
  ProfileResponse,
  ProfileSaveInput,
  apiError,
  calculateGoals,
} from '@mundfuld/shared';
import { profiles, weightLogs } from '../db/schema.js';
import { userIdOf } from '../middleware/require-auth.js';
import type { AppDb } from '../services/food-search.js';

const INVALID = 'Tjek dine oplysninger – nogle af felterne er ikke udfyldt korrekt.';

async function loadProfile(db: AppDb, userId: string): Promise<Profile | null> {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  if (!row) return null;
  const [weight] = await db
    .select({ weightKg: weightLogs.weightKg })
    .from(weightLogs)
    .where(eq(weightLogs.userId, userId))
    .orderBy(desc(weightLogs.date))
    .limit(1);
  return {
    sex: row.sex as Profile['sex'],
    birthYear: row.birthYear,
    heightCm: row.heightCm,
    activityFactor: row.activityFactor,
    goal: row.goal as Profile['goal'],
    paceKgPerWeek: row.paceKgPerWeek,
    kcalTarget: row.kcalTarget,
    proteinGTarget: row.proteinGTarget,
    carbsGTarget: row.carbsGTarget,
    fatGTarget: row.fatGTarget,
    autoSendTranscript: row.autoSendTranscript,
    latestWeightKg: weight?.weightKg ?? null,
  };
}

/** Mounted behind requireAuth. */
export function profileRouter(getDb: () => AppDb): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const body: ProfileResponse = { profile: await loadProfile(getDb(), userIdOf(res.locals)) };
    res.json(body);
  });

  /** Calculates goals from onboarding answers without saving anything. */
  router.post('/calculate', (req, res) => {
    const parsed = GoalInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json(apiError('VALIDATION_FAILED', INVALID));
      return;
    }
    const body: GoalResultSchema = calculateGoals(parsed.data);
    res.json(body);
  });

  /** Saves onboarding answers. Targets are always calculated here, never taken from the client. */
  router.put('/', async (req, res) => {
    const parsed = ProfileSaveInput.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json(apiError('VALIDATION_FAILED', INVALID));
      return;
    }
    const input = parsed.data;
    const userId = userIdOf(res.locals);
    const goals = calculateGoals(input);
    const values = {
      userId,
      sex: input.sex,
      birthYear: input.birthYear,
      heightCm: input.heightCm,
      activityFactor: input.activityFactor,
      goal: input.goal,
      paceKgPerWeek: input.goal === 'maintain' ? 0 : input.paceKgPerWeek,
      kcalTarget: goals.kcalTarget,
      proteinGTarget: goals.proteinG,
      carbsGTarget: goals.carbsG,
      fatGTarget: goals.fatG,
    };
    const db = getDb();
    const { userId: _ignored, ...updatable } = values;
    await db.insert(profiles).values(values).onConflictDoUpdate({
      target: profiles.userId,
      set: updatable,
    });
    await db
      .insert(weightLogs)
      .values({ userId, date: input.localDate, weightKg: input.weightKg })
      .onConflictDoUpdate({
        target: [weightLogs.userId, weightLogs.date],
        set: { weightKg: input.weightKg },
      });
    const body: ProfileResponse = { profile: await loadProfile(db, userId) };
    res.json(ProfileResponse.parse(body));
  });

  return router;
}
