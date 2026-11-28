import { type BetaFeature, type Profile, hasBetaFeature } from '@mundfuld/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useSession } from './session';

/**
 * The signed-in user's beta switches for the logging screens (Log mad, review, Ret mængde,
 * search, barcode). Loaded with GET /api/profile whenever the screen comes into view, so a
 * switch turned on in Indstillinger shows up when the user comes back. Until the profile has
 * loaded (or when it fails) every feature counts as off – beta UI never blocks the normal flow.
 */
export function useBetaFlags(): {
  profile: Profile | null;
  has: (feature: BetaFeature) => boolean;
} {
  const { api } = useSession();
  const [profile, setProfile] = useState<Profile | null>(null);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      api
        .getProfile()
        .then((p) => {
          if (alive) setProfile(p);
        })
        .catch(() => undefined);
      return () => {
        alive = false;
      };
    }, [api]),
  );

  const has = useCallback((feature: BetaFeature) => hasBetaFeature(profile, feature), [profile]);
  return { profile, has };
}
