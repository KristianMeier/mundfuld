import { createPrivateKey, sign } from 'node:crypto';
import type { AppleOptions, GoogleOptions } from 'better-auth/social-providers';
import type { AuthProviders } from '@mundfuld/shared';

/** The iOS app's bundle id (apps/mobile/app.json). Native Apple ID tokens carry it as `aud`. */
export const APPLE_APP_BUNDLE_ID = 'app.mundfuld';

/** Apple allows a client secret to live at most 6 months; we make a fresh one per cold start. */
const APPLE_SECRET_LIFETIME_S = 180 * 24 * 3600;

/** The two providers Mundfuld supports, as plain objects (a subset of Better Auth's option). */
export type SocialProvidersConfig = { google?: GoogleOptions; apple?: AppleOptions };

type Env = Record<string, string | undefined>;

function value(env: Env, name: string): string | undefined {
  const v = env[name]?.trim();
  return v ? v : undefined;
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

/**
 * A .p8 key pasted into an env var often arrives with literal "\n" instead of line breaks
 * (Vercel's UI keeps real line breaks, `.env` files usually don't).
 */
export function normalizePrivateKey(raw: string): string {
  return raw.replace(/\\n/g, '\n').trim();
}

export type AppleSecretInput = {
  teamId: string;
  keyId: string;
  /** The Services ID (web client id), e.g. app.mundfuld.web. */
  serviceId: string;
  /** Contents of the AuthKey_XXXX.p8 file (PKCS#8 PEM, P-256). */
  privateKey: string;
  now?: Date;
};

/**
 * Sign in with Apple's client secret: an ES256 JWT signed with the .p8 key
 * (https://developer.apple.com/documentation/accountorganizationaldatasharing/creating-a-client-secret).
 */
export function createAppleClientSecret(input: AppleSecretInput): string {
  const iat = Math.floor((input.now ?? new Date()).getTime() / 1000);
  const header = { alg: 'ES256', kid: input.keyId, typ: 'JWT' };
  const payload = {
    iss: input.teamId,
    iat,
    exp: iat + APPLE_SECRET_LIFETIME_S,
    aud: 'https://appleid.apple.com',
    sub: input.serviceId,
  };
  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const key = createPrivateKey(normalizePrivateKey(input.privateKey));
  // JWS ES256 wants the raw r||s signature, not DER.
  const signature = sign('sha256', Buffer.from(signingInput), { key, dsaEncoding: 'ieee-p1363' });
  return `${signingInput}.${base64url(signature)}`;
}

/**
 * Social providers from env. A provider is only registered when all its variables are set,
 * so the feature stays dormant until the keys exist (docs/social-login-setup.md).
 *
 * Google: GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET (web client); GOOGLE_IOS_CLIENT_ID and
 * GOOGLE_ANDROID_CLIENT_ID are optional extra ID-token audiences for the app.
 * Apple: APPLE_SERVICE_ID, APPLE_TEAM_ID, APPLE_KEY_ID and APPLE_PRIVATE_KEY.
 */
export function socialProvidersFromEnv(env: Env = process.env): SocialProvidersConfig {
  const providers: SocialProvidersConfig = {};

  const googleWeb = value(env, 'GOOGLE_CLIENT_ID');
  const googleSecret = value(env, 'GOOGLE_CLIENT_SECRET');
  if (googleWeb && googleSecret) {
    const extra = [value(env, 'GOOGLE_IOS_CLIENT_ID'), value(env, 'GOOGLE_ANDROID_CLIENT_ID')];
    const ids = [googleWeb, ...extra.filter((id): id is string => !!id)];
    // The first id is the primary one (used for the web redirect flow); all are valid audiences.
    providers.google = {
      clientId: ids.length === 1 ? googleWeb : ids,
      clientSecret: googleSecret,
      prompt: 'select_account',
    };
  }

  const serviceId = value(env, 'APPLE_SERVICE_ID');
  const teamId = value(env, 'APPLE_TEAM_ID');
  const keyId = value(env, 'APPLE_KEY_ID');
  const privateKey = value(env, 'APPLE_PRIVATE_KEY');
  if (serviceId && teamId && keyId && privateKey) {
    providers.apple = {
      clientId: serviceId,
      clientSecret: createAppleClientSecret({ teamId, keyId, serviceId, privateKey }),
      appBundleIdentifier: APPLE_APP_BUNDLE_ID,
      // Web ID tokens have the Services ID as audience, native iOS ones the bundle id.
      audience: [serviceId, APPLE_APP_BUNDLE_ID],
    };
  }

  return providers;
}

/** What GET /api/auth-providers reports. */
export function enabledProviders(config: SocialProvidersConfig | undefined): AuthProviders {
  return { google: !!config?.google, apple: !!config?.apple };
}

/** A name for users whose provider sent none (Apple only sends it on the first sign-in). */
export function fallbackName(name: string | null | undefined, email: string | null | undefined) {
  const trimmed = name?.trim();
  if (trimmed) return trimmed;
  const local = email?.split('@')[0]?.trim();
  return local ? local : 'Mundfuld-bruger';
}
