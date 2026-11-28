import * as z from 'zod/mini';

/**
 * Beta features a user can switch on in Indstillinger → "Beta-features". Stored per user in
 * profiles.beta_features. A feature's UI only appears when its switch is on. Removing a key
 * here is safe: the server drops unknown keys when it reads the profile.
 */
export const BETA_FEATURES = [
  'garmin',
  'sources',
  'refine',
  'multiMeal',
  'whatsMissing',
  'recipes',
  'dietGuidelines',
  'offline',
  'canteen',
  'household',
] as const;
export const BetaFeature = z.enum(BETA_FEATURES);
export type BetaFeature = z.infer<typeof BetaFeature>;

/** The full set of switched-on features (PATCH /api/profile replaces the whole list). */
export const BetaFeatures = z.array(BetaFeature).check(
  z.maxLength(BETA_FEATURES.length),
  z.refine((list) => new Set(list).size === list.length, 'Duplicate beta feature'),
);
export type BetaFeatures = z.infer<typeof BetaFeatures>;

/** Keeps known keys only, in BETA_FEATURES order, without duplicates. */
export function knownBetaFeatures(values: readonly string[] | null | undefined): BetaFeature[] {
  const set = new Set(values ?? []);
  return BETA_FEATURES.filter((f) => set.has(f));
}

/** True when the profile has the beta feature switched on. */
export function hasBetaFeature(
  profile: { betaFeatures: readonly string[] } | null | undefined,
  feature: BetaFeature,
): boolean {
  return profile?.betaFeatures.includes(feature) ?? false;
}

/** The list with one feature switched on or off (for a settings switch). */
export function withBetaFeature(
  current: readonly string[],
  feature: BetaFeature,
  on: boolean,
): BetaFeature[] {
  const rest = knownBetaFeatures(current).filter((f) => f !== feature);
  return on ? knownBetaFeatures([...rest, feature]) : rest;
}
