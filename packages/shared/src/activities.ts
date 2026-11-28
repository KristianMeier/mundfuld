import * as z from 'zod/mini';
import { IsoDate } from './diary.js';

/**
 * Activities (beta "garmin", SPEC.md 15.1). The device parses the .FIT file and sends only
 * this summary – GPS tracks, heart rate and every other record stay on the phone/browser.
 * kcal is exactly what the file says (session total_calories) or null if the file has none.
 */
export const ActivitySource = z.enum(['fit', 'demo']);
export type ActivitySource = z.infer<typeof ActivitySource>;

/** Longest activity accepted (48 h) – longer is a broken file, not a workout. */
export const ACTIVITY_MAX_DURATION_S = 48 * 3600;
/** Highest kcal accepted for one activity (an ultra race is ~10.000). */
export const ACTIVITY_MAX_KCAL = 15_000;
/** Most activities in one POST (a multisport file has a handful of sessions). */
export const ACTIVITIES_PER_UPLOAD_MAX = 50;

/** FIT sport enum name as the FIT SDK spells it ("running", "cycling", "fitnessEquipment"). */
export const ActivitySport = z.string().check(z.regex(/^[a-z][A-Za-z0-9]{0,39}$/));

/** ISO 8601 UTC timestamp with a Z ("2026-11-22T07:30:00.000Z"). */
export const IsoUtcDateTime = z.string().check(
  z.regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/),
  z.refine((s) => !Number.isNaN(Date.parse(s)), 'Ugyldigt tidspunkt'),
);

/** One activity as the device sends it. `startedAt` is the dedupe key (one per user). */
export const NewActivity = z.object({
  /** The user's local calendar date the activity started on. */
  date: IsoDate,
  startedAt: IsoUtcDateTime,
  sport: ActivitySport,
  durationS: z.number().check(z.int(), z.minimum(1), z.maximum(ACTIVITY_MAX_DURATION_S)),
  kcal: z.nullable(z.number().check(z.int(), z.minimum(0), z.maximum(ACTIVITY_MAX_KCAL))),
});
export type NewActivity = z.infer<typeof NewActivity>;

/** POST /api/activities */
export const NewActivitiesInput = z.object({
  activities: z.array(NewActivity).check(z.minLength(1), z.maxLength(ACTIVITIES_PER_UPLOAD_MAX)),
});
export type NewActivitiesInput = z.infer<typeof NewActivitiesInput>;

export const Activity = z.object({
  id: z.string(),
  date: z.string(),
  startedAt: z.string(),
  sport: z.string(),
  durationS: z.number(),
  kcal: z.nullable(z.number()),
  source: ActivitySource,
});
export type Activity = z.infer<typeof Activity>;

/** POST /api/activities response: what was added, and how many were already there. */
export const AddActivitiesResponse = z.object({
  added: z.array(Activity),
  duplicates: z.number(),
});
export type AddActivitiesResponse = z.infer<typeof AddActivitiesResponse>;

export const ActivitiesQuery = z.object({ date: IsoDate });

/** GET /api/activities?date= : the day's activities and the kcal they add to the budget. */
export const ActivitiesDay = z.object({
  date: z.string(),
  activities: z.array(Activity),
  burnedKcal: z.number(),
});
export type ActivitiesDay = z.infer<typeof ActivitiesDay>;

/** kcal the day's activities add to the budget (activities without kcal add nothing). */
export function burnedKcal(activities: readonly { kcal: number | null }[]): number {
  return activities.reduce((sum, a) => sum + (a.kcal ?? 0), 0);
}

/**
 * The day's kcal budget: the user's own target plus what the activities burned. null when
 * the user has no target (Mundfuld never computes one).
 */
export function kcalBudget(target: number | null, burned: number): number | null {
  return target === null ? null : target + Math.max(0, burned);
}
