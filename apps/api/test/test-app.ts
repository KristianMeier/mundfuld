import type { Express } from 'express';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createAuth } from '../src/auth.js';
import type { AppDb } from '../src/services/food-search.js';
import { createTestDb } from './test-db.js';

export const TEST_ORIGIN = 'http://localhost:3000';

/** Full app on an in-memory database with real Better Auth. */
export async function createTestApp(): Promise<{
  app: Express;
  db: AppDb;
  close: () => Promise<void>;
}> {
  const { db, close } = await createTestDb();
  const auth = createAuth(db, {
    baseURL: TEST_ORIGIN,
    secret: 'test-secret-for-vitest-only-0123456789',
  });
  const app = createApp({ db: () => db, auth: () => auth });
  return { app, db, close };
}

let counter = 0;

export type SignUpBody = {
  name?: string;
  email?: string;
  password?: string;
  healthDataConsent?: unknown;
  isAdult?: unknown;
};

/** Signs up a fresh user; the returned agent keeps the session cookie. */
export async function signUp(app: Express, overrides: SignUpBody = {}) {
  counter += 1;
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/sign-up/email')
    .set('Origin', TEST_ORIGIN)
    .send({
      name: 'Test',
      email: `user${counter}-${Date.now()}@example.com`,
      password: 'korrekt-hest-1',
      healthDataConsent: true,
      isAdult: true,
      ...overrides,
    });
  return { agent, res };
}
