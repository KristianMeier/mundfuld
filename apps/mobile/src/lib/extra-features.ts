import { type BetaFeature, type Profile, hasBetaFeature } from '@mundfuld/shared';
import type { IconName } from '@/components/icon';
import { optionalFeatures } from './build-features';

/**
 * The optional features the app has UI for ("Ekstra funktioner" in Indstillinger). Internally
 * they are still beta features (`profiles.beta_features`, BETA_FEATURES in shared) – only the
 * wording the user sees changed (App Store guideline 2.2: no "beta" in a shipped app).
 * Today the app has UI for every key in BETA_FEATURES; a new key that is web-only stays out of
 * this list (and so gets no switch in the app) until the app has its UI.
 */
export const APP_EXTRA_FEATURES = [
  'garmin',
  'whatsMissing',
  'recipes',
  'dietGuidelines',
  'household',
  'sources',
  'refine',
  'multiMeal',
  'offline',
  'canteen',
] as const satisfies readonly BetaFeature[];

export type AppExtraFeature = (typeof APP_EXTRA_FEATURES)[number];

/** The extra features this build offers a switch for (features.json "optional"). */
export function switchableExtraFeatures(): AppExtraFeature[] {
  const optional = optionalFeatures();
  return APP_EXTRA_FEATURES.filter((f) => optional.includes(f));
}

export const EXTRA_FEATURE_ICONS: Record<AppExtraFeature, IconName> = {
  garmin: 'activity',
  whatsMissing: 'target',
  recipes: 'recipe',
  dietGuidelines: 'leaf',
  household: 'users',
  sources: 'info',
  refine: 'pencil',
  multiMeal: 'calendar',
  offline: 'wifiOff',
  canteen: 'utensils',
};

/** How many of the app's extra features are switched on ("Ekstra funktioner (3 slået til)"). */
export function enabledExtraFeatures(profile: Profile | null | undefined): number {
  return switchableExtraFeatures().filter((f) => hasBetaFeature(profile, f)).length;
}
