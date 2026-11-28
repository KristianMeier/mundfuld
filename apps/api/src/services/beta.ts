import { eq } from 'drizzle-orm';
import { type BetaFeature, knownBetaFeatures } from '@mundfuld/shared';
import { profiles } from '../db/schema.js';
import type { AppDb } from './food-search.js';

/** The user's switched-on beta features (Indstillinger → "Beta-features"); unknown keys dropped. */
export async function userBetaFeatures(db: AppDb, userId: string): Promise<BetaFeature[]> {
  const [row] = await db
    .select({ betaFeatures: profiles.betaFeatures })
    .from(profiles)
    .where(eq(profiles.userId, userId));
  return knownBetaFeatures(row?.betaFeatures);
}

/** True when the user has switched on the beta feature. */
export async function userHasBeta(
  db: AppDb,
  userId: string,
  feature: BetaFeature,
): Promise<boolean> {
  return (await userBetaFeatures(db, userId)).includes(feature);
}
