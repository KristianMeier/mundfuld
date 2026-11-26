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
