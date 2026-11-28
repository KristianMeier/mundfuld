import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  ActivitiesDay,
  ApiErrorBody,
  DEMO_SEED_DAYS,
  DemoStartResponse,
  DiaryDay,
  HistoryResponse,
  addIsoDays,
  nutritionForGrams,
} from '@mundfuld/shared';
import { diaryEntries, foods, sessions, users } from '../db/schema.js';
import { type FoodParser, createMockParser } from '../services/claude.js';
import { DEMO_ACTIVITIES, DEMO_FOODS, demoDay } from '../services/demo-plan.js';
import type { AppDb } from '../services/food-search.js';
import { demoFixture, insertDemoFoods } from '../../test/demo-foods.js';
import { TEST_ORIGIN, createTestApp } from '../../test/test-app.js';

let app: Express;
let db: AppDb;
let close: () => Promise<void>;
let parserCalls = 0;
const mock = createMockParser();
const countingParser: FoodParser = {
  model: mock.model,
  parse: (input) => {
    parserCalls++;
    return mock.parse(input);
  },
};

beforeAll(async () => {
  ({ app, db, close } = await createTestApp({
    parser: countingParser,
    aiDailyLimit: 60,
    demoAiLimit: 3,
    demoPerIpPerHour: 1000,
  }));
  await insertDemoFoods(db);
}, 60_000);
afterAll(() => close());

const TODAY = '2026-11-26';

async function startDemo(localDate = TODAY) {
  const agent = request.agent(app);
  const res = await agent.post('/api/demo/start').set('Origin', TEST_ORIGIN).send({ localDate });
  return { agent, res };
}

function fixtureRow(sourceId: string) {
  const row = demoFixture.foods.find((r) => r.source_id === sourceId);
  if (!row) throw new Error(`FoodID ${sourceId} missing in demo-foods.json`);
  return row;
}

describe('demo plan', () => {
  it('uses only real FCDB foods with the exact FCDB name', () => {
    for (const f of Object.values(DEMO_FOODS)) {
      expect(fixtureRow(f.id).name_da).toBe(f.name);
    }
  });

  it('plans realistic full days (about 1.400–2.900 kcal)', () => {
    for (let daysAgo = 1; daysAgo < DEMO_SEED_DAYS; daysAgo++) {
      const kcal = demoDay(daysAgo, daysAgo % 7).reduce(
        (sum, item) =>
          sum + nutritionForGrams(fixtureRow(DEMO_FOODS[item.food].id), item.grams).kcal,
        0,
      );
      expect(kcal, `day -${daysAgo}`).toBeGreaterThan(daysAgo === 9 ? 1000 : 1400);
      expect(kcal, `day -${daysAgo}`).toBeLessThan(2900);
    }
  });

  it('today has breakfast and lunch only', () => {
    expect([...new Set(demoDay(0, 4).map((i) => i.meal))]).toEqual(['breakfast', 'lunch']);
  });
});

describe('POST /api/demo/start', () => {
  it('creates a demo user with a session, targets and 14 days of entries ending today', async () => {
    const before = Date.now();
    const { agent, res } = await startDemo();
    expect(res.status).toBe(201);
    const body = DemoStartResponse.parse(res.body);
    expect(body.entries).toBeGreaterThan(100);
    const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    expect(cookies.some((c) => c.startsWith('better-auth.session_token='))).toBe(true);
    expect(cookies.every((c) => /HttpOnly/i.test(c))).toBe(true);

    const [user] = await db.select().from(users).where(eq(users.id, body.user.id));
    expect(user?.isDemo).toBe(true);
    expect(user?.email).toMatch(/@demo\.mundfuld\.invalid$/);
    expect(user?.healthDataConsentAt).not.toBeNull();
    expect(user?.adultConfirmedAt).not.toBeNull();
    const expires = user?.demoExpiresAt?.getTime() ?? 0;
    expect(expires).toBeGreaterThanOrEqual(before + 24 * 3600_000 - 1000);
    expect(expires).toBeLessThanOrEqual(Date.now() + 24 * 3600_000 + 1000);
    const [session] = await db.select().from(sessions).where(eq(sessions.userId, body.user.id));
    expect(session?.expiresAt.getTime()).toBe(expires);

    // The cookie works like a normal login.
    const session2 = await agent.get('/api/auth/get-session');
    expect(session2.body.user).toMatchObject({ isDemo: true });
    const profile = await agent.get('/api/profile');
    expect(profile.body.profile).toMatchObject({ kcalTarget: 2000 });
    const day = DiaryDay.parse((await agent.get('/api/diary').query({ date: TODAY })).body);
    expect(day.meals.breakfast.entries.length).toBeGreaterThan(0);
    expect(day.meals.dinner.entries).toEqual([]);
    const history = HistoryResponse.parse(
      (await agent.get('/api/history').query({ from: addIsoDays(TODAY, -13), to: TODAY })).body,
    );
    expect(history.days.every((d) => d.entryCount > 0)).toBe(true);
    const earlier = await agent.get('/api/diary').query({ date: addIsoDays(TODAY, -14) });
    expect(DiaryDay.parse(earlier.body).totals.kcal).toBe(0);
  });

  it('computes nutrition from the foods table (same as a normal save)', async () => {
    const { res } = await startDemo();
    const userId = DemoStartResponse.parse(res.body).user.id;
    const rows = await db
      .select({
        grams: diaryEntries.grams,
        kcal: diaryEntries.kcal,
        protein: diaryEntries.proteinG,
        per100: foods.kcal100g,
        protein100: foods.protein100g,
        carbs100: foods.carbs100g,
        fat100: foods.fat100g,
      })
      .from(diaryEntries)
      .innerJoin(foods, eq(foods.id, diaryEntries.foodId))
      .where(eq(diaryEntries.userId, userId));
    expect(rows.length).toBeGreaterThan(100);
    for (const r of rows) {
      const n = nutritionForGrams(
        {
          kcal: r.per100 ?? 0,
          protein: r.protein100 ?? 0,
          carbs: r.carbs100 ?? 0,
          fat: r.fat100 ?? 0,
        },
        r.grams,
      );
      expect(r.kcal).toBe(n.kcal);
      expect(r.protein).toBe(n.protein);
    }
  });

  it('switches the garmin beta on and seeds demo activities over the 14 days', async () => {
    const { agent } = await startDemo();
    const profile = await agent.get('/api/profile');
    expect(profile.body.profile.betaFeatures).toEqual(['garmin']);

    const days = await Promise.all(
      Array.from({ length: DEMO_SEED_DAYS }, (_, i) =>
        agent.get('/api/activities').query({ date: addIsoDays(TODAY, -i) }),
      ),
    );
    const all = days.flatMap((r) => ActivitiesDay.parse(r.body).activities);
    expect(all).toHaveLength(DEMO_ACTIVITIES.length);
    expect(all.every((a) => a.source === 'demo' && a.kcal !== null && a.kcal > 0)).toBe(true);
    const today = ActivitiesDay.parse(days[0]?.body);
    expect(today.activities.map((a) => a.sport)).toEqual(['running']);
    expect(today.burnedKcal).toBe(DEMO_ACTIVITIES.find((a) => a.daysAgo === 0)?.kcal);
    // Nothing outside the 14 days.
    const earlier = await agent.get('/api/activities').query({ date: addIsoDays(TODAY, -14) });
    expect(ActivitiesDay.parse(earlier.body).activities).toEqual([]);
  });

  it('plans realistic demo activities (FIT sport names, 15–120 min, 100–700 kcal)', () => {
    for (const a of DEMO_ACTIVITIES) {
      expect(a.daysAgo).toBeLessThan(DEMO_SEED_DAYS);
      expect(a.sport).toMatch(/^(running|walking|cycling|training|hiking|swimming)$/);
      expect(a.durationMin).toBeGreaterThanOrEqual(15);
      expect(a.durationMin).toBeLessThanOrEqual(120);
      expect(a.kcal).toBeGreaterThanOrEqual(100);
      expect(a.kcal).toBeLessThanOrEqual(700);
    }
  });

  it('uses DEMO_AI_LIMIT instead of AI_DAILY_LIMIT for demo users', async () => {
    const { agent } = await startDemo();
    parserCalls = 0;
    const parse = () =>
      agent.post('/api/log/parse').send({ text: 'to rugbrød', localTime: '2026-11-26T08:00:00' });
    for (let i = 0; i < 3; i++) expect((await parse()).status).toBe(200);
    const blocked = await parse();
    expect(blocked.status).toBe(429);
    expect(ApiErrorBody.parse(blocked.body).error.code).toBe('RATE_LIMITED');
    expect(parserCalls).toBe(3);
  });

  it('refuses an expired demo session even before the cron runs', async () => {
    const { agent, res } = await startDemo();
    const userId = DemoStartResponse.parse(res.body).user.id;
    await db
      .update(users)
      .set({ demoExpiresAt: new Date(Date.now() - 1000) })
      .where(eq(users.id, userId));
    const r = await agent.get('/api/profile');
    expect(r.status).toBe(401);
    expect(ApiErrorBody.parse(r.body).error.code).toBe('DEMO_EXPIRED');
  });

  it('accepts consent: true from the clients and stays compatible without it', async () => {
    const res = await request(app)
      .post('/api/demo/start')
      .set('Origin', TEST_ORIGIN)
      .send({ localDate: TODAY, consent: true });
    expect(res.status).toBe(201);
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, DemoStartResponse.parse(res.body).user.id));
    expect(user?.healthDataConsentAt).not.toBeNull();
    // Old app builds send only { localDate }.
    expect((await startDemo()).res.status).toBe(201);
  });

  it('falls back to the server date for an invalid local date', async () => {
    const { res } = await startDemo('2026-13-45');
    expect(res.status).toBe(201);
  });
});

describe('demo rate limits', () => {
  it('limits starts per IP', async () => {
    const limited = await createTestApp({ demoPerIpPerHour: 1 });
    try {
      await insertDemoFoods(limited.db);
      expect((await request(limited.app).post('/api/demo/start').send({})).status).toBe(201);
      const second = await request(limited.app).post('/api/demo/start').send({});
      expect(second.status).toBe(429);
      expect(ApiErrorBody.parse(second.body).error.message).toMatch(/demoen/);
    } finally {
      await limited.close();
    }
  }, 60_000);

  it('has a global brake on demo users per hour', async () => {
    const limited = await createTestApp({ demoPerIpPerHour: 100, demoMaxPerHour: 1 });
    try {
      expect((await request(limited.app).post('/api/demo/start').send({})).status).toBe(201);
      const busy = await request(limited.app).post('/api/demo/start').send({});
      expect(busy.status).toBe(503);
      expect(ApiErrorBody.parse(busy.body).error.code).toBe('DEMO_BUSY');
    } finally {
      await limited.close();
    }
  }, 60_000);
});
