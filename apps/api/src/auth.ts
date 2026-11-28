import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { expo } from '@better-auth/expo';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { eq } from 'drizzle-orm';
import * as schema from './db/schema.js';
import type { AppDb } from './services/food-search.js';
import {
  type SocialProvidersConfig,
  fallbackName,
  socialProvidersFromEnv,
} from './services/social-auth.js';

export const MIN_PASSWORD_LENGTH = 10;

/** The mobile app's deep-link scheme (apps/mobile/app.json `scheme`). */
export const MOBILE_APP_ORIGIN = 'mundfuld://';

/** Sign in with Apple posts the web callback (response_mode=form_post) from this origin. */
export const APPLE_ORIGIN = 'https://appleid.apple.com';

/** The only path whose new users get the consent timestamps at creation. */
const EMAIL_SIGN_UP_PATH = '/sign-up/email';

export type AuthOptions = {
  baseURL?: string | undefined;
  secret?: string | undefined;
  /** Google/Apple. Default: from env (only providers with all their keys). Tests pass fakes. */
  socialProviders?: SocialProvidersConfig | undefined;
};

/**
 * Better Auth: email + password, sessions in httpOnly cookies (SPEC.md F1), plus "Fortsæt med
 * Google/Apple" when their keys are in env (docs/social-login-setup.md).
 * Email sign-up requires `healthDataConsent: true` and `isAdult: true` in the request body;
 * the timestamps are stored on the user (SPEC.md section 11). Google/Apple users are created
 * without them and accept on the consent screen (POST /api/me/consent); until then
 * requireAuth answers 403 CONSENT_REQUIRED.
 */
export function createAuth(db: AppDb, options: AuthOptions = {}) {
  const baseURL = options.baseURL ?? process.env['APP_URL'];
  const socialProviders = options.socialProviders ?? socialProvidersFromEnv();
  return betterAuth({
    appName: 'Mundfuld',
    baseURL,
    secret: options.secret ?? process.env['AUTH_SECRET'],
    basePath: '/api/auth',
    // The apex domain redirects to www, but accept it in case a form posts from there.
    // 'mundfuld://' is the mobile app (M11): the Expo plugin copies its expo-origin header into
    // Origin. Without a host/path the pattern matches every mundfuld:// URL (store and dev builds).
    // Apple's web flow posts the callback from appleid.apple.com (only trusted when Apple is on).
    trustedOrigins: [
      'https://www.mundfuld.app',
      'https://mundfuld.app',
      MOBILE_APP_ORIGIN,
      ...(socialProviders.apple ? [APPLE_ORIGIN] : []),
    ],
    plugins: [expo()],
    database: drizzleAdapter(db, { provider: 'pg', usePlural: true, schema }),
    socialProviders,
    account: {
      accountLinking: {
        enabled: true,
        // No automatic linking: Mundfuld never verifies emails, so anyone could create an email +
        // password account with someone else's address and get the owner's later Google/Apple
        // login linked into it (account takeover). A Google/Apple login whose email already has
        // an account fails with account_not_linked (Danish message on the login screen).
        disableImplicitLinking: true,
      },
    },
    // A failed Google/Apple redirect flow lands on the login page with ?error=<code>.
    ...(baseURL ? { onAPIError: { errorURL: `${baseURL.replace(/\/+$/, '')}/login` } } : {}),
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
      // Demo users (F12) live 24 h and must never become someone's Google/Apple account.
      validateUserInfo: async ({ user, source }) => {
        if (source.action !== 'link-account' || typeof user.id !== 'string') return;
        const [row] = await db
          .select({ isDemo: schema.users.isDemo })
          .from(schema.users)
          .where(eq(schema.users.id, user.id));
        if (row?.isDemo) return { error: 'DEMO_NOT_LINKABLE', errorDescription: 'Demo account' };
        return;
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== EMAIL_SIGN_UP_PATH) return;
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
          before: async (user, ctx) => {
            // Apple sends the name only on the very first sign-in, and the user may withhold it.
            const name = fallbackName(user.name, user.email);
            // Email sign-up has passed the consent and age check in the hook above. Every other
            // way in (Google, Apple) starts without consent; the consent screen sets it.
            if (ctx?.path !== EMAIL_SIGN_UP_PATH) {
              return { data: { ...user, name, healthDataConsentAt: null, adultConfirmedAt: null } };
            }
            const now = new Date();
            return { data: { ...user, name, healthDataConsentAt: now, adultConfirmedAt: now } };
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
