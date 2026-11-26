import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { expo } from '@better-auth/expo';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import * as schema from './db/schema.js';
import type { AppDb } from './services/food-search.js';

export const MIN_PASSWORD_LENGTH = 10;

/** The mobile app's deep-link scheme (apps/mobile/app.json `scheme`). */
export const MOBILE_APP_ORIGIN = 'mundfuld://';

export type AuthOptions = {
  baseURL?: string | undefined;
  secret?: string | undefined;
};

/**
 * Better Auth: email + password, sessions in httpOnly cookies (SPEC.md F1).
 * Sign-up requires `healthDataConsent: true` and `isAdult: true` in the request body;
 * the timestamps are stored on the user (SPEC.md section 11).
 */
export function createAuth(db: AppDb, options: AuthOptions = {}) {
  return betterAuth({
    appName: 'Mundfuld',
    baseURL: options.baseURL ?? process.env['APP_URL'],
    secret: options.secret ?? process.env['AUTH_SECRET'],
    basePath: '/api/auth',
    // The apex domain redirects to www, but accept it in case a form posts from there.
    // 'mundfuld://' is the mobile app (M11): the Expo plugin copies its expo-origin header into
    // Origin. Without a host/path the pattern matches every mundfuld:// URL (store and dev builds).
    trustedOrigins: ['https://www.mundfuld.app', 'https://mundfuld.app', MOBILE_APP_ORIGIN],
    plugins: [expo()],
    database: drizzleAdapter(db, { provider: 'pg', usePlural: true, schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      autoSignIn: true,
      requireEmailVerification: false,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // refresh daily
    },
    user: {
      additionalFields: {
        isDemo: { type: 'boolean', required: false, defaultValue: false, input: false },
        demoExpiresAt: { type: 'date', required: false, input: false },
        healthDataConsentAt: { type: 'date', required: false, input: false },
        adultConfirmedAt: { type: 'date', required: false, input: false },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== '/sign-up/email') return;
        const body = (ctx.body ?? {}) as Record<string, unknown>;
        if (body['healthDataConsent'] !== true) {
          throw new APIError('BAD_REQUEST', {
            message: 'Du skal give samtykke til behandling af helbredsoplysninger.',
            code: 'CONSENT_REQUIRED',
          });
        }
        if (body['isAdult'] !== true) {
          throw new APIError('BAD_REQUEST', {
            message: 'Du skal være mindst 18 år for at bruge Mundfuld.',
            code: 'ADULT_REQUIRED',
          });
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // Only reached after the sign-up hook above has checked consent and age.
          before: async (user) => {
            const now = new Date();
            return { data: { ...user, healthDataConsentAt: now, adultConfirmedAt: now } };
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
