import { randomBytes } from 'node:crypto';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import {
  DEMO_LIFETIME_HOURS,
  DEMO_SEED_DAYS,
  addIsoDays,
  hasCompleteNutrition,
  nutritionForGrams,
} from '@mundfuld/shared';
import type { Auth } from '../auth.js';
import { activities, diaryEntries, foods, profiles, sessions, users } from '../db/schema.js';
import { DEMO_ACTIVITIES, DEMO_FOODS, DEMO_FOOD_IDS, demoDay } from './demo-plan.js';
import type { AppDb } from './food-search.js';

/** Demo users created in the last hour across all visitors (cheap global brake on abuse). */
export const DEFAULT_DEMO_MAX_PER_HOUR = 200;
/** The demo's optional targets (F2 ranges) so the diary shows "kcal tilbage". */
export const DEMO_TARGETS = { kcal: 2000, protein: 90 } as const;
const DEMO_NAME = 'Demo';
/** Reserved TLD (RFC 2606): never deliverable, never collides with a real sign-up. */
const DEMO_EMAIL_DOMAIN = 'demo.mundfuld.invalid';

/** Meal → hour of day for created_at, so "Seneste" and entry order look natural. */
const MEAL_HOUR = { breakfast: 7, lunch: 12, dinner: 18, snack: 15 } as const;

export class DemoError extends Error {
  constructor(
    readonly status: 503,
    readonly code: 'DEMO_BUSY',
    message: string,
  ) {
    super(message);
  }
}

export type DemoStart = {
  userId: string;
  expiresAt: Date;
  entries: number;
  /** Set-Cookie headers from Better Auth (the session cookie). */
  cookies: string[];
};

function weekdayOf(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

/**
 * Creates a fresh demo user with a Better Auth session (F12). The user is created through
 * Better Auth's own sign-up API (random unguessable email + password nobody knows), so the
 * session and its signed cookie are made exactly like a normal login – no auth plugin and no
 * hand-made cookies. Consent/18+ are set by the normal sign-up hook: the demo screen states
 * both. Then: is_demo + demo_expires_at, session expiry capped at the same time, targets,
 * and 14 days of diary entries in ONE bulk insert.
 */
export async function startDemo(
  db: AppDb,
  auth: Auth,
  opts: { localDate: string; headers: Headers; maxPerHour?: number },
): Promise<DemoStart> {
  const maxPerHour = opts.maxPerHour ?? DEFAULT_DEMO_MAX_PER_HOUR;
  const [recent] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(and(eq(users.isDemo, true), gt(users.createdAt, sql`now() - interval '1 hour'`)));
  if ((recent?.n ?? 0) >= maxPerHour) {
    throw new DemoError(
      503,
      'DEMO_BUSY',
      'Demoen er meget brugt lige nu. Prøv igen om lidt, eller opret en konto.',
    );
  }

  const token = randomBytes(16).toString('hex');
  const body = {
    name: DEMO_NAME,
    email: `demo-${token}@${DEMO_EMAIL_DOMAIN}`,
    password: randomBytes(24).toString('base64url'),
    // The clients show da.auth.demoConsent before starting and send `consent: true` (optional
    // for old app builds, see DemoStartInput); the sign-up hook in auth.ts checks these two.
    healthDataConsent: true,
    isAdult: true,
  };
  const { headers, response } = await auth.api.signUpEmail({
    body,
    headers: opts.headers,
    returnHeaders: true,
  });
  const userId = response.user.id;
  const expiresAt = new Date(Date.now() + DEMO_LIFETIME_HOURS * 3600_000);

  const foodRows = await db
    .select({
      id: foods.id,
      sourceId: foods.sourceId,
      kcal: foods.kcal100g,
      protein: foods.protein100g,
      carbs: foods.carbs100g,
      fat: foods.fat100g,
    })
    .from(foods)
    .where(and(eq(foods.source, 'fcdb'), inArray(foods.sourceId, DEMO_FOOD_IDS)));
  const bySourceId = new Map(foodRows.map((f) => [f.sourceId, f]));

  const values: (typeof diaryEntries.$inferInsert)[] = [];
  for (let daysAgo = DEMO_SEED_DAYS - 1; daysAgo >= 0; daysAgo--) {
    const date = addIsoDays(opts.localDate, -daysAgo);
    demoDay(daysAgo, weekdayOf(date)).forEach((item, idx) => {
      const food = bySourceId.get(DEMO_FOODS[item.food].id);
      // A food missing from the database (e.g. renamed in a new FCDB version) is skipped.
      if (!food || !hasCompleteNutrition({ ...food, fiber: null, sugar: null, salt: null })) {
        return;
      }
      const n = nutritionForGrams(
        {
          kcal: food.kcal ?? 0,
          protein: food.protein ?? 0,
          carbs: food.carbs ?? 0,
          fat: food.fat ?? 0,
        },
        item.grams,
      );
      const hour = String(MEAL_HOUR[item.meal]).padStart(2, '0');
      values.push({
        userId,
        date,
        meal: item.meal,
        foodId: food.id,
        grams: item.grams,
        unit: item.unit ?? null,
        unitCount: item.unitCount ?? null,
        kcal: n.kcal,
        proteinG: n.protein,
        carbsG: n.carbs,
        fatG: n.fat,
        logSource: item.logSource,
        createdAt: new Date(Date.parse(`${date}T${hour}:00:00Z`) + idx * 1000),
      });
    });
  }

  const activityValues: (typeof activities.$inferInsert)[] = DEMO_ACTIVITIES.filter(
    (a) => a.daysAgo < DEMO_SEED_DAYS,
  ).map((a) => {
    const date = addIsoDays(opts.localDate, -a.daysAgo);
    return {
      userId,
      date,
      startedAt: new Date(`${date}T${a.utc}:00Z`),
      sport: a.sport,
      durationS: a.durationMin * 60,
      kcal: a.kcal,
      source: 'demo',
    };
  });

  await Promise.all([
    db.update(users).set({ isDemo: true, demoExpiresAt: expiresAt }).where(eq(users.id, userId)),
    db.update(sessions).set({ expiresAt }).where(eq(sessions.userId, userId)),
    db.insert(profiles).values({
      userId,
      kcalTarget: DEMO_TARGETS.kcal,
      proteinGTarget: DEMO_TARGETS.protein,
      // The demo shows the Garmin beta (with demo activities) so it can be seen without a watch.
      betaFeatures: ['garmin'],
    }),
    values.length > 0 ? db.insert(diaryEntries).values(values) : Promise.resolve(),
    db.insert(activities).values(activityValues),
  ]);

  return { userId, expiresAt, entries: values.length, cookies: headers.getSetCookie() };
}
