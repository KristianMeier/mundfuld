import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { ProfileService } from '../api/profile.service';
import { AuthService, userNeedsConsent } from './auth.service';

// Note: inject() only works before the first `await` in a guard, so every dependency
// is injected up front.

/**
 * Logged-in users only; others go to /login. A Google/Apple user who has not accepted the
 * consent screen yet goes to /samtykke (the API answers 403 CONSENT_REQUIRED until then).
 */
export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const user = await auth.ensureLoaded();
  if (!user) return router.parseUrl('/login');
  return userNeedsConsent(user) ? router.parseUrl('/samtykke') : true;
};

/** The consent screen: only for signed-in users who still need it. */
export const consentGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const user = await auth.ensureLoaded();
  if (!user) return router.parseUrl('/login');
  return userNeedsConsent(user) ? true : router.parseUrl('/');
};

/** Login/sign-up pages: logged-in users go straight to the app. */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const user = await auth.ensureLoaded();
  return user ? router.parseUrl('/') : true;
};

/** App pages need a finished onboarding. */
export const onboardedGuard: CanActivateFn = async () => {
  const profiles = inject(ProfileService);
  const router = inject(Router);
  try {
    const profile = await profiles.load();
    return profile ? true : router.parseUrl('/onboarding');
  } catch {
    return router.parseUrl('/login');
  }
};
