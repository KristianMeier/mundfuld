import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from '@/lib/secure-store';
import { API_URL } from './config';

/**
 * Better Auth client for the app (SPEC.md 14.1 "Login"). @better-auth/expo stores the session
 * cookie in expo-secure-store (Keychain / Android Keystore) and sends it plus an `expo-origin`
 * header ("mundfuld://…") on every auth call. The server trusts that origin (apps/api/src/auth.ts).
 * The API's auth routes live at the default /api/auth, so baseURL is just the site.
 */
export const authClient = createAuthClient({
  baseURL: API_URL,
  plugins: [
    expoClient({
      scheme: 'mundfuld',
      storagePrefix: 'mundfuld',
      storage: SecureStore,
    }),
  ],
});
