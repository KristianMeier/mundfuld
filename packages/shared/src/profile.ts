import * as z from 'zod/mini';
import { ACTIVITY_FACTORS, PACES } from './nutrition.js';

export const MIN_AGE = 18;

const isoDate = z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/));

/** Onboarding answers (SPEC.md F2). Used by /api/profile/calculate and PUT /api/profile. */
export const GoalInputSchema = z.object({
  sex: z.enum(['male', 'female', 'other']),
  birthYear: z.number().check(
    z.int(),
    z.minimum(1900),
    z.refine((y) => new Date().getFullYear() - y >= MIN_AGE, 'Du skal være mindst 18 år.'),
  ),
  heightCm: z.number().check(z.minimum(100), z.maximum(250)),
  weightKg: z.number().check(z.minimum(30), z.maximum(300)),
  activityFactor: z.literal(ACTIVITY_FACTORS),
  goal: z.enum(['lose', 'maintain', 'gain']),
  paceKgPerWeek: z.literal(PACES),
});
export type GoalInputSchema = z.infer<typeof GoalInputSchema>;

/** PUT /api/profile: onboarding answers + the user's local date (to log today's weight). */
export const ProfileSaveInput = z.extend(GoalInputSchema, { localDate: isoDate });
export type ProfileSaveInput = z.infer<typeof ProfileSaveInput>;

export const GoalResultSchema = z.object({
  age: z.number(),
  bmr: z.number(),
  tdee: z.number(),
  kcalTarget: z.number(),
  proteinG: z.number(),
  carbsG: z.number(),
  fatG: z.number(),
  limitedBySafetyFloor: z.boolean(),
});
export type GoalResultSchema = z.infer<typeof GoalResultSchema>;

export const Profile = z.object({
  sex: z.enum(['male', 'female', 'other']),
  birthYear: z.number(),
  heightCm: z.number(),
  activityFactor: z.number(),
  goal: z.enum(['lose', 'maintain', 'gain']),
  paceKgPerWeek: z.number(),
  kcalTarget: z.number(),
  proteinGTarget: z.number(),
  carbsGTarget: z.number(),
  fatGTarget: z.number(),
  autoSendTranscript: z.boolean(),
  latestWeightKg: z.nullable(z.number()),
});
export type Profile = z.infer<typeof Profile>;

/** GET/PUT /api/profile. `profile` is null until onboarding is done. */
export const ProfileResponse = z.object({ profile: z.nullable(Profile) });
export type ProfileResponse = z.infer<typeof ProfileResponse>;
