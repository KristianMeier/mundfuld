/**
 * Where the app finds the API. Production by default; set EXPO_PUBLIC_API_URL (for example
 * in apps/mobile/.env.local) to point a dev session at `npm run dev` on your PC – use the PC's
 * LAN address, not localhost, when the app runs on a phone. EXPO_PUBLIC_ values are inlined
 * into the bundle and are public: never put a secret in one.
 */
export const PRODUCTION_API_URL = 'https://www.mundfuld.app';

export function resolveApiUrl(value: string | undefined): string {
  const url = (value ?? '').trim() || PRODUCTION_API_URL;
  return url.replace(/\/+$/, '');
}

export const API_URL = resolveApiUrl(process.env.EXPO_PUBLIC_API_URL);

/**
 * "Fortsæt med Google/Apple" (docs/social-login-setup.md). Client ids are public by design
 * (they ship in every app), so EXPO_PUBLIC_ is fine – the secrets live only on the server.
 * Unset = the button is hidden.
 * - EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: the web client id (Google puts it in the ID token's aud).
 * - EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: the iOS client id (iOS only; also gives the URL scheme).
 * - EXPO_PUBLIC_APPLE_SIGN_IN=true: Sign in with Apple is enabled for app.mundfuld.
 * Process.env must be read with literal names, or Expo cannot inline the values.
 */
export type SocialConfig = {
  googleWebClientId: string | undefined;
  googleIosClientId: string | undefined;
  appleEnabled: boolean;
};

function clean(value: string | undefined): string | undefined {
  const v = (value ?? '').trim();
  return v ? v : undefined;
}

export function resolveSocialConfig(env: {
  googleWebClientId?: string | undefined;
  googleIosClientId?: string | undefined;
  apple?: string | undefined;
}): SocialConfig {
  return {
    googleWebClientId: clean(env.googleWebClientId),
    googleIosClientId: clean(env.googleIosClientId),
    appleEnabled: clean(env.apple)?.toLowerCase() === 'true',
  };
}

export const SOCIAL_CONFIG = resolveSocialConfig({
  googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  googleIosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  apple: process.env.EXPO_PUBLIC_APPLE_SIGN_IN,
});
