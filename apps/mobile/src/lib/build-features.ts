import { BETA_FEATURES, type BetaFeature, type Profile } from '@mundfuld/shared';
import config from '@/config/features.json';

/**
 * Build-time switch for the optional ("beta") features – src/config/features.json.
 * App Review sees a small, finished app: features set to "off" have no switch and no UI in this
 * build, even if the user switched them on on the web. The server keeps the user's real list.
 */
export type FeatureMode = 'off' | 'optional' | 'always';

export function featureMode(
  feature: BetaFeature,
  table: Partial<Record<string, unknown>> = config,
): FeatureMode {
  const v = table[feature];
  return v === 'optional' || v === 'always' ? v : 'off';
}

/** Features that get a switch under Indstillinger → Ekstra funktioner. */
export function optionalFeatures(table: Partial<Record<string, unknown>> = config): BetaFeature[] {
  return BETA_FEATURES.filter((f) => featureMode(f, table) === 'optional');
}

/** What the app shows: the user's switches limited to "optional" features, plus all "always". */
export function effectiveBetaFeatures(
  stored: readonly string[],
  table: Partial<Record<string, unknown>> = config,
): BetaFeature[] {
  return BETA_FEATURES.filter((f) => {
    const mode = featureMode(f, table);
    return mode === 'always' || (mode === 'optional' && stored.includes(f));
  });
}

/** The profile as the app sees it (betaFeatures filtered by the build config). */
export function profileForApp<P extends Profile | null>(
  profile: P,
  table: Partial<Record<string, unknown>> = config,
): P {
  if (!profile) return profile;
  return { ...profile, betaFeatures: effectiveBetaFeatures(profile.betaFeatures, table) };
}

/**
 * The list to send with PATCH /api/profile: the app's choice for its optional features, and the
 * server's stored value for everything else (so switching a feature in the app never turns off
 * one the user enabled on the web, and "always" features are not written to the server).
 */
export function betaFeaturesToSave(
  appChoice: readonly string[],
  storedOnServer: readonly string[],
  table: Partial<Record<string, unknown>> = config,
): BetaFeature[] {
  return BETA_FEATURES.filter((f) =>
    featureMode(f, table) === 'optional' ? appChoice.includes(f) : storedOnServer.includes(f),
  );
}
