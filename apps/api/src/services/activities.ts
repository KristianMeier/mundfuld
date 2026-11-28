import { and, asc, eq } from 'drizzle-orm';
import {
  type ActivitiesDay,
  type Activity,
  type AddActivitiesResponse,
  type NewActivity,
  burnedKcal,
  hasBetaFeature,
  knownBetaFeatures,
} from '@mundfuld/shared';
import { activities, profiles } from '../db/schema.js';
import type { AppDb } from './food-search.js';

export class ActivityError extends Error {
  constructor(
    readonly status: 403 | 404,
    readonly code: 'FORBIDDEN' | 'NOT_FOUND',
    message: string,
  ) {
    super(message);
  }
}

type ActivityRow = typeof activities.$inferSelect;

function toActivity(r: ActivityRow): Activity {
  return {
    id: r.id,
    date: r.date,
    startedAt: r.startedAt.toISOString(),
    sport: r.sport,
    durationS: r.durationS,
    kcal: r.kcal,
    source: r.source === 'demo' ? 'demo' : 'fit',
  };
}

/** True when the user has switched on the "garmin" beta feature. */
export async function hasGarmin(db: AppDb, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ betaFeatures: profiles.betaFeatures })
    .from(profiles)
    .where(eq(profiles.userId, userId));
  return hasBetaFeature({ betaFeatures: knownBetaFeatures(row?.betaFeatures) }, 'garmin');
}

export async function listActivities(
  db: AppDb,
  userId: string,
  date: string,
): Promise<ActivitiesDay> {
  const rows = await db
    .select()
    .from(activities)
    .where(and(eq(activities.userId, userId), eq(activities.date, date)))
    .orderBy(asc(activities.startedAt));
  const list = rows.map(toActivity);
  return { date, activities: list, burnedKcal: burnedKcal(list) };
}

/**
 * Adds the activities the device parsed. The same start time can only exist once per user
 * (unique index), so uploading the same file again adds nothing and counts as duplicates.
 * Requires the "garmin" beta feature.
 */
export async function addActivities(
  db: AppDb,
  userId: string,
  items: NewActivity[],
): Promise<AddActivitiesResponse> {
  if (!(await hasGarmin(db, userId))) {
    throw new ActivityError(
      403,
      'FORBIDDEN',
      'Slå “Træning fra .FIT-fil” til under Indstillinger → Beta-features først.',
    );
  }
  // Duplicates inside one upload (same start time twice) count once.
  const unique = [...new Map(items.map((a) => [a.startedAt, a])).values()];
  const inserted = await db
    .insert(activities)
    .values(
      unique.map((a) => ({
        userId,
        date: a.date,
        startedAt: new Date(a.startedAt),
        sport: a.sport,
        durationS: a.durationS,
        kcal: a.kcal,
        source: 'fit',
      })),
    )
    .onConflictDoNothing({ target: [activities.userId, activities.startedAt] })
    .returning();
  const added = inserted.map(toActivity).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return { added, duplicates: items.length - added.length };
}

export async function deleteActivity(db: AppDb, userId: string, id: string): Promise<void> {
  const deleted = await db
    .delete(activities)
    .where(and(eq(activities.id, id), eq(activities.userId, userId)))
    .returning({ id: activities.id });
  if (deleted.length === 0) {
    throw new ActivityError(404, 'NOT_FOUND', 'Aktiviteten findes ikke.');
  }
}
