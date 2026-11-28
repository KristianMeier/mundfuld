import type { AuthProviders, SocialProvider } from '@mundfuld/shared';
import type { SocialConfig } from './config';

/** An ID token from the native Google/Apple sheet, sent to Better Auth's /sign-in/social. */
export type SocialCredential = {
  token: string;
  /** Apple sends the name only the first time a user signs in. */
  user?: { name?: { firstName?: string; lastName?: string }; email?: string };
};

/** Native sign-in sheets. null = the user cancelled. A seam so tests never load native code. */
export type NativeSocial = {
  google(config: SocialConfig): Promise<SocialCredential | null>;
  apple(): Promise<SocialCredential | null>;
};

/** Thrown when the native module is missing (Expo Go has no Google Sign-In). */
export class SocialUnavailableError extends Error {
  constructor() {
    super('Native sign-in module is not available');
    this.name = 'SocialUnavailableError';
  }
}

/**
 * Which buttons to show (iOS only; the web preview shows none): Apple when it is enabled,
 * Google when both its client ids are set. App Store guideline 4.8: an app that offers Google
 * login must also offer Sign in with Apple, so Google only appears together with Apple.
 */
export function socialProvidersFor(config: SocialConfig, platform: string): AuthProviders {
  const apple = platform === 'ios' && config.appleEnabled;
  const google =
    !!config.googleWebClientId &&
    platform === 'ios' &&
    !!config.googleIosClientId &&
    apple;
  return { google, apple };
}

export type { SocialProvider };
