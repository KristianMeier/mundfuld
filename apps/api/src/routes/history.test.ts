import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiErrorBody, HistoryResponse, nutritionForGrams, sumMacros } from '@mundfuld/shared';
import { foodId, per100 } from '../../test/foods.js';
import { createTestApp, signUp } from '../../test/test-app.js';
import type { AppDb } from '../services/food-search.js';

let app: Express;
let db: AppDb;
let close: () => Promise<void>;
let rugbrod: string; // FoodID 1671
let leverpostej: string; // FoodID 1010

beforeAll(async () => {
  ({ app, db, close } = await createTestApp());
  rugbrod = await foodId(db, '1671');
  leverpostej = await foodId(db, '1010');
}, 60_000);
afterAll(() => close());

type Agent = Awaited<ReturnType<typeof signUp>>['agent'];

async function log(agent: Agent, date: string, items: { foodId: string; grams: number }[]) {
  const res = await agent.post('/api/diary/entries').send({
    date,
    meal: 'lunch',
    items: items.map((i) => ({ ...i, logSource: 'search' })),
  });
  expect(res.status).toBe(201);
}

async function history(agent: Agent, from: string, to: string) {
  const res = await agent.get('/api/history').query({ from, to });
  expect(res.status).toBe(200);
  return HistoryResponse.parse(res.body);
}

describe('GET /api/history', () => {
  it('returns 401 without a session', async () => {
    const res = await request(app)
      .get('/api/history')
      .query({ from: '2026-11-23', to: '2026-11-29' });
    expect(res.status).toBe(401);
  });

  it('sums each day, fills gaps with empty days and returns targets', async () => {
    const { agent } = await signUp(app);
    await agent.put('/api/profile').send({ kcalTarget: 2000, proteinGTarget: 120 });
    await log(agent, '2026-11-23', [{ foodId: rugbrod, grams: 90 }]);
    await log(agent, '2026-11-23', [{ foodId: leverpostej, grams: 30 }]);
    await log(agent, '2026-11-26', [{ foodId: rugbrod, grams: 45 }]);

    const h = await history(agent, '2026-11-23', '2026-11-29');
    expect(h.targets).toEqual({ kcal: 2000, protein: 120 });
    expect(h.days.map((d) => d.date)).toEqual([
      '2026-11-23',
      '2026-11-24',
      '2026-11-25',
      '2026-11-26',
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
    ]);
    const monday = sumMacros([
      nutritionForGrams(per100('1671'), 90),
      nutritionForGrams(per100('1010'), 30),
    ]);
    expect(h.days[0]).toEqual({ date: '2026-11-23', entryCount: 2, totals: monday });
    expect(h.days[1]).toEqual({
      date: '2026-11-24',
      entryCount: 0,
      totals: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    });
    expect(h.days[3]?.totals).toEqual(nutritionForGrams(per100('1671'), 45));
  });

  it('uses the stored local dates as-is, whatever the server timezone', async () => {
    const { agent } = await signUp(app);
    // Late-evening Danish entries must stay on their own local date (no UTC shift).
    await log(agent, '2026-03-28', [{ foodId: rugbrod, grams: 90 }]);
    await log(agent, '2026-03-29', [{ foodId: rugbrod, grams: 45 }]); // DST starts in Denmark
    await log(agent, '2026-10-25', [{ foodId: rugbrod, grams: 45 }]); // DST ends
    const spring = await history(agent, '2026-03-28', '2026-03-30');
    expect(spring.days.map((d) => [d.date, d.entryCount])).toEqual([
      ['2026-03-28', 1],
      ['2026-03-29', 1],
      ['2026-03-30', 0],
    ]);
    const autumn = await history(agent, '2026-10-25', '2026-10-25');
    expect(autumn.days).toHaveLength(1);
    expect(autumn.days[0]?.entryCount).toBe(1);
  });

  it('only counts the signed-in user’s entries', async () => {
    const a = await signUp(app);
    const b = await signUp(app);
    await log(a.agent, '2026-11-24', [{ foodId: rugbrod, grams: 90 }]);
    const hb = await history(b.agent, '2026-11-23', '2026-11-29');
    expect(hb.days.every((d) => d.entryCount === 0 && d.totals.kcal === 0)).toBe(true);
    expect(hb.targets).toEqual({ kcal: null, protein: null });
  });

  it('accepts exactly 92 days', async () => {
    const { agent } = await signUp(app);
    const h = await history(agent, '2026-01-01', '2026-04-02');
    expect(h.days).toHaveLength(92);
  });

  it.each([
    ['93 days', { from: '2026-01-01', to: '2026-04-03' }],
    ['to before from', { from: '2026-11-29', to: '2026-11-23' }],
    ['a missing date', { from: '2026-11-23' }],
    ['an invalid date', { from: '2026-02-30x', to: '2026-03-01' }],
  ])('rejects %s with a Danish message', async (_label, query) => {
    const { agent } = await signUp(app);
    const res = await agent.get('/api/history').query(query);
    expect(res.status).toBe(400);
    expect(ApiErrorBody.parse(res.body).error.message).toMatch(/interval/);
  });
});
