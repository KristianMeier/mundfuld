import { router } from 'expo-router';
import { Alert } from 'react-native';
import { da } from '@/i18n/da';
import type { ApiClient } from './api';
import { haptic } from './haptics';

const t = da.diaryExtra.demo;

/** Whole hours left of a demo (rounded up, at least 0). null without an end time. */
export function demoHoursLeft(expiresAt: string | null | undefined, now = Date.now()): number | null {
  if (!expiresAt) return null;
  const end = Date.parse(expiresAt);
  if (Number.isNaN(end)) return null;
  return Math.max(0, Math.ceil((end - now) / 3_600_000));
}

/** "Prøveadgang – slettes om 23 t" (or "om under 1 t"). */
export function demoRowText(expiresAt: string | null | undefined, now = Date.now()): string {
  const hours = demoHoursLeft(expiresAt, now);
  return hours === null ? t.rowNoTime : t.row(hours);
}

/** A promise-shaped native confirm (iOS alert). */
function confirm(title: string, message: string, ok: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: da.common.cancel, style: 'cancel', onPress: () => resolve(false) },
        { text: ok, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

export type EndDemoDeps = {
  api: Pick<ApiClient, 'deleteAccount'>;
  /** SessionProvider.signOut – clears the cookie, caches, queue and widget. */
  signOut: () => Promise<void>;
  /** Called once the user said yes, before the delete – the place to show "Sletter…". */
  onConfirmed?: () => void;
};

/**
 * The one way a demo ends in the app (the diary's row and "Log ud" in Indstillinger).
 * Ends a demo like the web's "Opret rigtig konto" (F12): asks first, then DELETE /api/me
 * (the demo user and all its data go right away) and signs out on the phone.
 * - `then: 'signup'` ("Opret konto" in the diary) opens sign-up afterwards;
 * - `then: 'login'` ("Log ud" in Indstillinger for a demo user) lands on login.
 * Resolves `true` when the demo was ended, `false` when the user cancelled; throws the
 * API error (Danish message) when the delete failed – nothing is signed out then.
 */
export async function confirmEndDemo(
  deps: EndDemoDeps,
  then: 'signup' | 'login' = 'signup',
): Promise<boolean> {
  haptic.warning();
  const ok =
    then === 'signup'
      ? await confirm(t.confirmTitle, t.confirmText, t.confirmCreate)
      : await confirm(t.logoutTitle, t.confirmText, t.confirmLogout);
  if (!ok) return false;
  deps.onConfirmed?.();
  await deps.api.deleteAccount();
  await deps.signOut();
  // signOut flips the root stack's guard to login/sign-up; sign-up is one step further.
  if (then === 'signup') setTimeout(() => router.replace('/signup'), 0);
  return true;
}
