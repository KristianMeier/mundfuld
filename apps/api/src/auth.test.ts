import type { Express } from 'express';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEST_ORIGIN, createTestApp, signUp } from '../test/test-app.js';
import { MOBILE_APP_ORIGIN, createAuth } from './auth.js';
import { users } from './db/schema.js';
import type { AppDb } from './services/food-search.js';

let app: Express;
let db: AppDb;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ app, db, close } = await createTestApp());
}, 60_000);
afterAll(() => close());

describe('sign-up', () => {
  it('creates a user, stores consent and age timestamps, and signs in', async () => {
    const { agent, res } = await signUp(app, { email: 'sofie@example.com' });
    expect(res.status).toBe(200);
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/better-auth\.session_token=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const [user] = await db.select().from(users).where(eq(users.email, 'sofie@example.com'));
    expect(user?.healthDataConsentAt).toBeInstanceOf(Date);
    expect(user?.adultConfirmedAt).toBeInstanceOf(Date);
    expect(user?.isDemo).toBe(false);

    const session = await agent.get('/api/auth/get-session');
    expect(session.body?.user?.email).toBe('sofie@example.com');
  });

  it('requires health-data consent', async () => {
    const { res } = await signUp(app, { healthDataConsent: false });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('CONSENT_REQUIRED');
    expect(res.body.message).toMatch(/samtykke/);
  });

  it('requires the user to confirm being 18+', async () => {
    const { res } = await signUp(app, { isAdult: 'yes' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('ADULT_REQUIRED');
  });

  it('requires at least 10 characters in the password', async () => {
    const { res } = await signUp(app, { password: 'kort12345' });
    expect(res.status).toBe(400);
  });

  it('ignores attempts to set server-owned fields', async () => {
    const email = 'sneaky@example.com';
    const res = await request(app).post('/api/auth/sign-up/email').set('Origin', TEST_ORIGIN).send({
      name: 'X',
      email,
      password: 'korrekt-hest-1',
      healthDataConsent: true,
      isAdult: true,
      isDemo: true,
    });
    // Better Auth rejects or ignores input:false fields; either way isDemo stays false.
    const [user] = await db.select().from(users).where(eq(users.email, email));
    if (res.status === 200) expect(user?.isDemo).toBe(false);
    else expect(user).toBeUndefined();
  });
});

describe('sign-in, session and sign-out', () => {
  it('signs in with email and password and keeps the session', async () => {
    await signUp(app, { email: 'mads@example.com' });
    const agent = request.agent(app);
    const login = await agent
      .post('/api/auth/sign-in/email')
      .set('Origin', TEST_ORIGIN)
      .send({ email: 'mads@example.com', password: 'korrekt-hest-1' });
    expect(login.status).toBe(200);
    expect((await agent.get('/api/profile')).status).toBe(200);

    const out = await agent.post('/api/auth/sign-out').set('Origin', TEST_ORIGIN).send({});
    expect(out.status).toBe(200);
    expect((await agent.get('/api/profile')).status).toBe(401);
  });

  it('rejects a wrong password', async () => {
    const res = await request(app)
      .post('/api/auth/sign-in/email')
      .set('Origin', TEST_ORIGIN)
      .send({ email: 'mads@example.com', password: 'forkert-kodeord' });
    expect(res.status).toBe(401);
  });
});

describe('protected routes', () => {
  it.each(['/api/profile', '/api/foods/search?q=ost'])(
    '%s returns 401 without a session',
    async (path) => {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    },
  );
});

describe('mobile app (Better Auth Expo plugin, M11)', () => {
  /** The cookie header the app sends: name=value pairs from Set-Cookie, like @better-auth/expo. */
  function cookieHeader(res: request.Response): string {
    const setCookie = res.headers['set-cookie'] as unknown as string[] | undefined;
    return (setCookie ?? []).map((c) => c.split(';')[0]).join('; ');
  }

  async function appSignUp(email: string) {
    const res = await request(app)
      .post('/api/auth/sign-up/email')
      .set('expo-origin', 'mundfuld://')
      .send({
        name: 'App',
        email,
        password: 'korrekt-hest-1',
        healthDataConsent: true,
        isAdult: true,
      });
    return { res, cookie: cookieHeader(res) };
  }

  it('signs up with consent and 18+, and the cookie works on /api routes', async () => {
    const { res, cookie } = await appSignUp('app-user@example.com');
    expect(res.status).toBe(200);
    expect(cookie).toMatch(/better-auth\.session_token=/);

    const profile = await request(app).get('/api/profile').set('Cookie', cookie);
    expect(profile.status).toBe(200);
    const session = await request(app).get('/api/auth/get-session').set('Cookie', cookie);
    expect(session.body?.user?.email).toBe('app-user@example.com');
  });

  it('still requires consent from the app', async () => {
    const res = await request(app)
      .post('/api/auth/sign-up/email')
      .set('expo-origin', 'mundfuld://')
      .send({
        name: 'X',
        email: 'app-noconsent@example.com',
        password: 'korrekt-hest-1',
        isAdult: true,
      });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('CONSENT_REQUIRED');
  });

  it('accepts cookie requests from the mundfuld:// origin (store and dev builds)', async () => {
    for (const origin of ['mundfuld://', 'mundfuld://192.168.1.20:8081']) {
      const { cookie } = await appSignUp(`app-out-${origin.length}@example.com`);
      const out = await request(app)
        .post('/api/auth/sign-out')
        .set('expo-origin', origin)
        .set('Cookie', cookie)
        .send({});
      expect(out.status).toBe(200);
      expect((await request(app).get('/api/profile').set('Cookie', cookie)).status).toBe(401);
    }
  });

  it('trusts only the mundfuld:// scheme besides the web origins', async () => {
    // Better Auth skips its origin check when NODE_ENV=test, so this asserts the same
    // trusted-origin matching the check uses in production (validateOrigin → trustedOrigins).
    const ctx = await createAuth(db, { baseURL: TEST_ORIGIN, secret: 'x'.repeat(32) }).$context;
    expect(ctx.trustedOrigins).toContain(MOBILE_APP_ORIGIN);
    for (const origin of [
      'mundfuld://',
      'mundfuld://192.168.1.20:8081',
      'https://www.mundfuld.app',
    ]) {
      expect(ctx.isTrustedOrigin(origin)).toBe(true);
    }
    // Expo Go (exp://) is only trusted when the API runs with NODE_ENV=development.
    for (const origin of ['exp://192.168.1.20:8081', 'https://evil.example', 'mundfuldx://']) {
      expect(ctx.isTrustedOrigin(origin)).toBe(false);
    }
  });
});
