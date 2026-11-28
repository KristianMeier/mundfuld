import { type BetaFeature, hasBetaFeature } from '@mundfuld/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useSession } from './session';

/**
 * Whether a beta feature is switched on, read from the profile each time the screen comes
 * into view (so switching it in Indstillinger shows up when you come back). False until known
 * and on errors – a beta extra never blocks the screen.
 */
export function useBetaFeature(feature: BetaFeature): boolean {
  const { api } = useSession();
  const [on, setOn] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      api
        .getProfile()
        .then((p) => {
          if (alive) setOn(hasBetaFeature(p, feature));
        })
        .catch(() => undefined);
      return () => {
        alive = false;
      };
    }, [api, feature]),
  );
  return on;
}
