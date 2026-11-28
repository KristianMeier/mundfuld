import { generateKeyPairSync, verify } from 'node:crypto';
import type { Express } from 'express';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthProviders } from '@mundfuld/shared';
import { insertDemoFoods } from '../test/demo-foods.js';
import { TEST_ORIGIN, createTestApp, signUp } from '../test/test-app.js';
import { APPLE_ORIGIN, createAuth } from './auth.js';
import { accounts, users } from './db/schema.js';
import type { AppDb } from './services/food-search.js';
import {
  APPLE_APP_BUNDLE_ID,
  type SocialProvidersConfig,
  createAppleClientSecret,
  enabledProviders,
  fallbackName,
  socialProvidersFromEnv,
} from './services/social-auth.js';

/**
 * Google and Apple are never called: the fake providers accept any ID token (verifyIdToken)
 * and Better Auth only decodes the claims from it. The redirect flow only builds a URL.
 */
const fakeProviders: SocialProvidersConfig = {
  google: {
    clientId: 'web-client.apps.googleusercontent.com',
    clientSecret: 'fake-google-secret',
    verifyIdToken: async () => true,
  },
  apple: {
    clientId: 'app.mundfuld.web',
    clientSecret: 'fake-apple-secret',
    appBundleIdentifier: APPLE_APP_BUNDLE_ID,
    verifyIdToken: async () => true,
  },
};

/** An unsigned JWT with the given claims (only decoded by the fake providers above). */
function fakeIdToken(claims: Record<string, unknown>): string {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${part({ alg: 'RS256', kid: 'test' })}.${part(claims)}.c2ln`;
}

function cookieOf(res: request.Response): string {
  const setCookie = res.headers['set-cookie'] as unknown as string[] | undefined;
  return (setCookie ?? []).map((c) => c.split(';')[0]).join('; ');
}

let app: Express;
let db: AppDb;
let close: () => Promise<void>;
let counter = 0;

beforeAll(async () => {
  ({ app, db, close } = await createTestApp({ socialProviders: fakeProviders }));
  await insertDemoFoods(db);
}, 60_000);
afterAll(() => close());

async function socialSignIn(
  provider: 'google' | 'apple',
  claims: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) {
  const res = await request(app)
    .post('/api/auth/sign-in/social')
    .set('Origin', TEST_ORIGIN)
    .send({ provider, idToken: { token: fakeIdToken(claims), ...extra } });
  return { res, cookie: cookieOf(res) };
}

function googleClaims(email: string, overrides: Record<string, unknown> = {}) {
  counter += 1;
  return { sub: `google-${counter}`, email, email_verified: true, name: 'Sofie', ...overrides };
}

describe('GET /api/auth-providers', () => {
  it('reports the configured providers', async () => {
    const res = await request(app).get('/api/auth-providers');
    expect(res.status).toBe(200);
    expect(AuthProviders.parse(res.body)).toEqual({ google: true, apple: true });
  });

  it('reports none when no keys are set', async () => {
    const plain = await createTestApp();
    try {
      const res = await request(plain.app).get('/api/auth-providers');
      expect(res.body).toEqual({ google: false, apple: false });
      // An unregistered provider cannot be used either.
      const signIn = await request(plain.app)
        .post('/api/auth/sign-in/social')
        .set('Origin', TEST_ORIGIN)
        .send({ provider: 'google', callbackURL: '/' });
      expect(signIn.status).toBe(404);
    } finally {
      await plain.close();
    }
  }, 60_000);
});

describe('social sign-in creates a user without consent', () => {
  it('signs up with a Google ID token, null consent, and is gated until consent', async () => {
    const email = 'google-new@example.com';
    const { res, cookie } = await socialSignIn('google', googleClaims(email));
    expect(res.status).toBe(200);
    expect(cookie).toMatch(/better-auth\.session_token=/);

    const [user] = await db.select().from(users).where(eq(users.email, email));
    expect(user?.name).toBe('Sofie');
    expect(user?.healthDataConsentAt).toBeNull();
    expect(user?.adultConfirmedAt).toBeNull();

    const session = await request(app).get('/api/auth/get-session').set('Cookie', cookie);
    expect(session.body.user.healthDataConsentAt).toBeNull();
    expect(session.body.user.adultConfirmedAt).toBeNull();

    for (const path of ['/api/profile', '/api/diary?dato=2026-11-28', '/api/me/sources']) {
      const blocked = await request(app).get(path).set('Cookie', cookie);
      expect(blocked.status, path).toBe(403);
      expect(blocked.body.error.code).toBe('CONSENT_REQUIRED');
    }
    // Export works without consent (the user may want their data and leave).
    expect((await request(app).get('/api/me/export').set('Cookie', cookie)).status).toBe(200);
  });

  it('POST /api/me/consent needs both answers, then opens the app', async () => {
    const email = 'google-consent@example.com';
    const { cookie } = await socialSignIn('google', googleClaims(email));

    for (const body of [{}, { healthDataConsent: true }, { healthDataConsent: true, isAdult: 1 }]) {
      const bad = await request(app).post('/api/me/consent').set('Cookie', cookie).send(body);
      expect(bad.status).toBe(400);
      expect(bad.body.error.code).toBe('VALIDATION_FAILED');
    }

    const ok = await request(app)
      .post('/api/me/consent')
      .set('Cookie', cookie)
      .send({ healthDataConsent: true, isAdult: true });
    expect(ok.status).toBe(204);

    const [user] = await db.select().from(users).where(eq(users.email, email));
    expect(user?.healthDataConsentAt).toBeInstanceOf(Date);
    expect(user?.adultConfirmedAt).toBeInstanceOf(Date);
    expect((await request(app).get('/api/profile').set('Cookie', cookie)).status).toBe(200);
    const session = await request(app).get('/api/auth/get-session').set('Cookie', cookie);
    expect(session.body.user.healthDataConsentAt).toBeTruthy();

    // A second call keeps the first timestamps.
    const first = user?.healthDataConsentAt?.getTime();
    await request(app)
      .post('/api/me/consent')
      .set('Cookie', cookie)
      .send({ healthDataConsent: true, isAdult: true });
    const [again] = await db.select().from(users).where(eq(users.email, email));
    expect(again?.healthDataConsentAt?.getTime()).toBe(first);
  });

  it('lets a user without consent delete the account', async () => {
    const email = 'google-leaves@example.com';
    const { cookie } = await socialSignIn('google', googleClaims(email));
    const res = await request(app)
      .delete('/api/me')
      .set('Cookie', cookie)
      .set('Origin', TEST_ORIGIN)
      .send({ confirm: 'SLET' });
    expect(res.status).toBe(204);
    expect(await db.select().from(users).where(eq(users.email, email))).toHaveLength(0);
  });

  it('POST /api/me/consent needs a session', async () => {
    const res = await request(app)
      .post('/api/me/consent')
      .send({ healthDataConsent: true, isAdult: true });
    expect(res.status).toBe(401);
  });

  it('creates an Apple user without a name (falls back to the email local part)', async () => {
    const email = 'abc123@privaterelay.appleid.com';
    const { res } = await socialSignIn('apple', {
      sub: 'apple-no-name',
      email,
      email_verified: 'true',
      aud: APPLE_APP_BUNDLE_ID,
    });
    expect(res.status).toBe(200);
    const [user] = await db.select().from(users).where(eq(users.email, email));
    expect(user?.name).toBe('abc123');
    expect(user?.healthDataConsentAt).toBeNull();
  });

  it('uses the name Apple sends on the first sign-in', async () => {
    const email = 'named@privaterelay.appleid.com';
    const { res } = await socialSignIn(
      'apple',
      { sub: 'apple-named', email, email_verified: true },
      { user: { name: { firstName: 'Mads', lastName: 'Jensen' } } },
    );
    expect(res.status).toBe(200);
    const [user] = await db.select().from(users).where(eq(users.email, email));
    expect(user?.name).toBe('Mads Jensen');
  });

  it('signs the same Apple user in again without creating a new one', async () => {
    const claims = { sub: 'apple-again', email: 'again@example.com', email_verified: true };
    await socialSignIn('apple', claims);
    const { res } = await socialSignIn('apple', claims);
    expect(res.status).toBe(200);
    expect(await db.select().from(users).where(eq(users.email, 'again@example.com'))).toHaveLength(
      1,
    );
  });
});

describe('account linking', () => {
  it('links Google to an existing email + password account with the same email', async () => {
    const email = 'linked@example.com';
    const { res: created } = await signUp(app, { email });
    expect(created.status).toBe(200);
    const [before] = await db.select().from(users).where(eq(users.email, email));

    const { res, cookie } = await socialSignIn('google', googleClaims(email));
    expect(res.status).toBe(200);
    const all = await db.select().from(users).where(eq(users.email, email));
    expect(all).toHaveLength(1);
    expect(all[0]?.id).toBe(before?.id);
    // Consent from the email sign-up stays, so the app opens straight away.
    expect(all[0]?.healthDataConsentAt).toBeInstanceOf(Date);
    expect((await request(app).get('/api/profile').set('Cookie', cookie)).status).toBe(200);

    const providers = await db
      .select({ providerId: accounts.providerId })
      .from(accounts)
      .where(eq(accounts.userId, before?.id ?? ''));
    expect(providers.map((p) => p.providerId).sort()).toEqual(['credential', 'google']);
  });

  it('does not link when the provider has not verified the email', async () => {
    const email = 'unverified@example.com';
    await signUp(app, { email });
    const { res } = await socialSignIn('google', googleClaims(email, { email_verified: false }));
    expect(res.status).toBe(401);
    const [user] = await db.select().from(users).where(eq(users.email, email));
    const linked = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.userId, user?.id ?? ''), eq(accounts.providerId, 'google')));
    expect(linked).toHaveLength(0);
  });

  it('never links a demo user', { timeout: 30_000 }, async () => {
    const demo = await request(app)
      .post('/api/demo/start')
      .set('Origin', TEST_ORIGIN)
      .send({ localDate: '2026-11-28' });
    expect(demo.status).toBe(201);
    const [demoUser] = await db.select().from(users).where(eq(users.id, demo.body.user.id));
    expect(demoUser?.isDemo).toBe(true);

    const { res } = await socialSignIn('google', googleClaims(demoUser?.email ?? ''));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('DEMO_NOT_LINKABLE');
    const linked = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.userId, demoUser?.id ?? ''), eq(accounts.providerId, 'google')));
    expect(linked).toHaveLength(0);
  });
});

describe('web redirect flow', () => {
  it('returns the Google authorization URL with our callback (nothing is fetched)', async () => {
    const res = await request(app)
      .post('/api/auth/sign-in/social')
      .set('Origin', TEST_ORIGIN)
      .send({ provider: 'google', callbackURL: '/', disableRedirect: true });
    expect(res.status).toBe(200);
    const url = new URL(res.body.url);
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('client_id')).toBe('web-client.apps.googleusercontent.com');
    expect(url.searchParams.get('redirect_uri')).toBe(`${TEST_ORIGIN}/api/auth/callback/google`);
  });

  it('returns the Apple authorization URL with form_post to our callback', async () => {
    const res = await request(app)
      .post('/api/auth/sign-in/social')
      .set('Origin', TEST_ORIGIN)
      .send({ provider: 'apple', callbackURL: '/', disableRedirect: true });
    expect(res.status).toBe(200);
    const url = new URL(res.body.url);
    expect(url.origin).toBe('https://appleid.apple.com');
    expect(url.searchParams.get('client_id')).toBe('app.mundfuld.web');
    expect(url.searchParams.get('response_mode')).toBe('form_post');
    expect(url.searchParams.get('redirect_uri')).toBe(`${TEST_ORIGIN}/api/auth/callback/apple`);
  });

  it('trusts appleid.apple.com only when Apple is configured', async () => {
    const secret = 'x'.repeat(32);
    const withApple = await createAuth(db, {
      baseURL: TEST_ORIGIN,
      secret,
      socialProviders: fakeProviders,
    }).$context;
    expect(withApple.isTrustedOrigin(APPLE_ORIGIN)).toBe(true);
    const without = await createAuth(db, { baseURL: TEST_ORIGIN, secret, socialProviders: {} })
      .$context;
    expect(without.isTrustedOrigin(APPLE_ORIGIN)).toBe(false);
  });
});

describe('socialProvidersFromEnv', () => {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const appleEnv = {
    APPLE_SERVICE_ID: 'app.mundfuld.web',
    APPLE_TEAM_ID: 'TEAM123456',
    APPLE_KEY_ID: 'KEY1234567',
    APPLE_PRIVATE_KEY: pem.replace(/\n/g, '\\n'),
  };

  it('registers nothing without env vars', () => {
    expect(socialProvidersFromEnv({})).toEqual({});
    expect(enabledProviders(socialProvidersFromEnv({}))).toEqual({ google: false, apple: false });
  });

  it('needs every variable of a provider', () => {
    expect(socialProvidersFromEnv({ GOOGLE_CLIENT_ID: 'id' }).google).toBeUndefined();
    const { APPLE_KEY_ID: _omit, ...partial } = appleEnv;
    expect(socialProvidersFromEnv(partial).apple).toBeUndefined();
    expect(socialProvidersFromEnv({ ...appleEnv, APPLE_TEAM_ID: '  ' }).apple).toBeUndefined();
  });

  it('configures Google with the app client ids as extra audiences', () => {
    const config = socialProvidersFromEnv({
      GOOGLE_CLIENT_ID: 'web',
      GOOGLE_CLIENT_SECRET: 'secret',
      GOOGLE_IOS_CLIENT_ID: 'ios',
      GOOGLE_ANDROID_CLIENT_ID: 'android',
    });
    expect(config.google?.clientId).toEqual(['web', 'ios', 'android']);
    expect(
      socialProvidersFromEnv({ GOOGLE_CLIENT_ID: 'w', GOOGLE_CLIENT_SECRET: 's' }).google,
    ).toMatchObject({ clientId: 'w' });
  });

  it('configures Apple with a generated client secret and both audiences', () => {
    const apple = socialProvidersFromEnv(appleEnv).apple;
    expect(apple?.clientId).toBe('app.mundfuld.web');
    expect(apple?.appBundleIdentifier).toBe('app.mundfuld');
    expect(apple?.audience).toEqual(['app.mundfuld.web', 'app.mundfuld']);
    expect(apple?.clientSecret?.split('.')).toHaveLength(3);
  });

  it('signs the Apple client secret as ES256 with the right claims', () => {
    const now = new Date('2026-11-28T12:00:00Z');
    const jwt = createAppleClientSecret({
      teamId: 'TEAM123456',
      keyId: 'KEY1234567',
      serviceId: 'app.mundfuld.web',
      privateKey: appleEnv.APPLE_PRIVATE_KEY,
      now,
    });
    const [h, p, s] = jwt.split('.') as [string, string, string];
    const header = JSON.parse(Buffer.from(h, 'base64url').toString());
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
    expect(header).toEqual({ alg: 'ES256', kid: 'KEY1234567', typ: 'JWT' });
    const iat = now.getTime() / 1000;
    expect(payload).toEqual({
      iss: 'TEAM123456',
      iat,
      exp: iat + 180 * 24 * 3600,
      aud: 'https://appleid.apple.com',
      sub: 'app.mundfuld.web',
    });
    // Apple allows at most 6 months.
    expect(payload.exp - payload.iat).toBeLessThanOrEqual(15_777_000);
    const ok = verify(
      'sha256',
      Buffer.from(`${h}.${p}`),
      { key: privateKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(s, 'base64url'),
    );
    expect(ok).toBe(true);
  });
});

describe('fallbackName', () => {
  it('prefers the name, then the email local part, then a generic name', () => {
    expect(fallbackName('  Sofie ', 'x@y.dk')).toBe('Sofie');
    expect(fallbackName('', 'mads.j@example.com')).toBe('mads.j');
    expect(fallbackName(undefined, undefined)).toBe('Mundfuld-bruger');
  });
});
