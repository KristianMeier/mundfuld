import type { Express } from 'express';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createAuth } from '../src/auth.js';
import { type FoodParser, createMockParser } from '../src/services/claude.js';
import type { AppDb } from '../src/services/food-search.js';
import { type Transcriber, createMockTranscriber } from '../src/services/scribe.js';
import type { OffClient } from '../src/services/off.js';
import type { SocialProvidersConfig } from '../src/services/social-auth.js';
import type { HouseholdLimits } from '../src/routes/household.js';
import { fixtureOffClient } from './off.js';
import { createTestDb } from './test-db.js';

export const TEST_ORIGIN = 'http://localhost:3000';

export type TestAppOptions = {
  /** Fake food parser; tests never call Claude. Default: the deterministic MOCK_AI parser. */
  parser?: FoodParser;
  /** Fake speech-to-text; tests never call ElevenLabs. Default: the MOCK_AI transcriber. */
  transcriber?: Transcriber;
  /** Fake Open Food Facts; tests never call OFF. Default: answers from test/fixtures/off. */
  off?: OffClient;
  aiDailyLimit?: number;
  aiPerMinuteLimit?: number;
  demoAiLimit?: number;
  demoPerIpPerHour?: number;
  demoMaxPerHour?: number;
  /** Google/Apple config (default: none, so env keys never leak into tests). Never real keys. */
  socialProviders?: SocialProvidersConfig;
  /** CRON_SECRET for the cron routes (default: none, so they refuse everything). */
  cronSecret?: string;
  /** Household rate limits (default: high, so tests are not stopped by them). */
  household?: HouseholdLimits;
};

/** Full app on an in-memory database with real Better Auth. */
export async function createTestApp(opts: TestAppOptions = {}): Promise<{
  app: Express;
  db: AppDb;
  close: () => Promise<void>;
}> {
  const { db, close } = await createTestDb();
  const auth = createAuth(db, {
    baseURL: TEST_ORIGIN,
    secret: 'test-secret-for-vitest-only-0123456789',
    socialProviders: opts.socialProviders ?? {},
  });
  const parser = opts.parser ?? createMockParser();
  const transcriber = opts.transcriber ?? createMockTranscriber();
  const off = opts.off ?? fixtureOffClient().client;
  const app = createApp({
    db: () => db,
    auth: () => auth,
    parser: () => parser,
    transcriber: () => transcriber,
    off: () => off,
    aiDailyLimit: opts.aiDailyLimit ?? 60,
    // High by default so tests that parse often aren't stopped by the burst limiter.
    aiPerMinuteLimit: opts.aiPerMinuteLimit ?? 1000,
    demoAiLimit: opts.demoAiLimit ?? 10,
    // High by default: every supertest request comes from the same IP.
    demoPerIpPerHour: opts.demoPerIpPerHour ?? 1000,
    demoMaxPerHour: opts.demoMaxPerHour ?? 1000,
    cronSecret: () => opts.cronSecret,
    household: opts.household ?? {
      invitationsPerHour: 1000,
      tokenChecksPerHour: 1000,
      sharesPerHour: 1000,
    },
  });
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
