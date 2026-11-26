import type { Express } from 'express';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEST_ORIGIN, createTestApp, signUp } from '../test/test-app.js';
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
