import * as z from 'zod/mini';
import {
  KCAL_TARGET_MAX,
  KCAL_TARGET_MIN,
  PROTEIN_TARGET_MAX,
  PROTEIN_TARGET_MIN,
} from './nutrition.js';
import { BetaFeature } from './beta.js';

/** Optional daily targets chosen by the user. null = no target. */
export const GoalsInput = z.object({
  kcalTarget: z.nullable(
    z.number().check(z.int(), z.minimum(KCAL_TARGET_MIN), z.maximum(KCAL_TARGET_MAX)),
  ),
  proteinGTarget: z.nullable(
    z.number().check(z.int(), z.minimum(PROTEIN_TARGET_MIN), z.maximum(PROTEIN_TARGET_MAX)),
  ),
});
export type GoalsInput = z.infer<typeof GoalsInput>;

export const Profile = z.object({
  kcalTarget: z.nullable(z.number()),
  proteinGTarget: z.nullable(z.number()),
  autoSendTranscript: z.boolean(),
  /** Switched-on beta features (Indstillinger → Beta-features). */
  betaFeatures: z.array(BetaFeature),
});
export type Profile = z.infer<typeof Profile>;

/** GET/PUT /api/profile. `profile` is null until the user has finished (or skipped) onboarding. */
export const ProfileResponse = z.object({ profile: z.nullable(Profile) });
export type ProfileResponse = z.infer<typeof ProfileResponse>;
