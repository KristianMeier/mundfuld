import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  ApiErrorBody,
  EntriesResponse,
  SavedMeal,
  SavedMealsResponse,
  nutritionForGrams,
  sumMacros,
} from '@mundfuld/shared';
import { foods } from '../db/schema.js';
import type { AppDb } from '../services/food-search.js';
import { foodId, per100 } from '../../test/foods.js';
import { createTestApp, signUp } from '../../test/test-app.js';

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

async function userWithBreakfast(): Promise<Agent> {
  const { agent } = await signUp(app);
  const res = await agent.post('/api/diary/entries').send({
    date: '2026-11-20',
    meal: 'breakfast',
    items: [
      { foodId: rugbrod, grams: 90, unit: 'skive', unitCount: 2, logSource: 'search' },
      { foodId: leverpostej, grams: 30, logSource: 'search' },
    ],
  });
  expect(res.status).toBe(201);
  return agent;
}

async function save(agent: Agent, name = 'Min standardmorgenmad') {
  return agent.post('/api/saved-meals').send({ name, date: '2026-11-20', meal: 'breakfast' });
}

describe('/api/saved-meals', () => {
  it.each([
    ['get', '/api/saved-meals'],
    ['post', '/api/saved-meals'],
    ['post', '/api/saved-meals/00000000-0000-4000-8000-000000000000/log'],
    ['delete', '/api/saved-meals/00000000-0000-4000-8000-000000000000'],
  ] as const)('%s %s returns 401 without a session', async (method, path) => {
    expect((await request(app)[method](path).send({})).status).toBe(401);
  });

  it('saves a diary meal with its foods and amounts, totals from the food data', async () => {
    const agent = await userWithBreakfast();
    const res = await save(agent, '  Min standardmorgenmad  ');
    expect(res.status).toBe(201);
    const meal = SavedMeal.parse(res.body);
    expect(meal.name).toBe('Min standardmorgenmad');
    expect(meal.items).toEqual([
      expect.objectContaining({ foodId: rugbrod, grams: 90, unit: 'skive', unitCount: 2 }),
      expect.objectContaining({ foodId: leverpostej, grams: 30, unit: null, unitCount: null }),
    ]);
    expect(meal.totals).toEqual(
      sumMacros([nutritionForGrams(per100('1671'), 90), nutritionForGrams(per100('1010'), 30)]),
    );
    const list = SavedMealsResponse.parse((await agent.get('/api/saved-meals').expect(200)).body);
    expect(list.meals.map((m) => m.id)).toEqual([meal.id]);
  });

  it('refuses an empty meal and a missing name', async () => {
    const agent = await userWithBreakfast();
    const empty = await agent
      .post('/api/saved-meals')
      .send({ name: 'Tom', date: '2026-11-20', meal: 'dinner' });
    expect(empty.status).toBe(400);
    expect(ApiErrorBody.parse(empty.body).error.code).toBe('EMPTY_MEAL');
    const noName = await save(agent, '   ');
    expect(noName.status).toBe(400);
    expect(ApiErrorBody.parse(noName.body).error.message).toMatch(/navn/);
    expect((await save(agent, 'x'.repeat(61))).status).toBe(400);
  });

  it('logs a saved meal with one tap: logSource repeat, nutrition from the current foods', async () => {
    const agent = await userWithBreakfast();
    const meal = SavedMeal.parse((await save(agent)).body);
    // A newer food version: the logged entry must use today's values, not a stored snapshot.
    await db.update(foods).set({ kcal100g: 300 }).where(eq(foods.id, leverpostej));
    try {
      const res = await agent
        .post(`/api/saved-meals/${meal.id}/log`)
        .send({ date: '2026-11-26', meal: 'lunch' });
      expect(res.status).toBe(201);
      const { entries } = EntriesResponse.parse(res.body);
      expect(entries).toHaveLength(2);
      expect(entries.every((e) => e.logSource === 'repeat' && e.meal === 'lunch')).toBe(true);
      expect(entries.every((e) => e.date === '2026-11-26')).toBe(true);
      expect(entries[0]).toMatchObject({ unit: 'skive', unitCount: 2, grams: 90 });
      expect(entries[1]?.nutrition.kcal).toBe(
        nutritionForGrams({ ...per100('1010'), kcal: 300 }, 30).kcal,
      );
    } finally {
      await db
        .update(foods)
        .set({ kcal100g: per100('1010').kcal })
        .where(eq(foods.id, leverpostej));
    }
  });

  it('only the owner can see, log or delete a saved meal', async () => {
    const owner = await userWithBreakfast();
    const meal = SavedMeal.parse((await save(owner)).body);
    const { agent: other } = await signUp(app);
    expect(SavedMealsResponse.parse((await other.get('/api/saved-meals')).body).meals).toEqual([]);
    const log = await other
      .post(`/api/saved-meals/${meal.id}/log`)
      .send({ date: '2026-11-26', meal: 'lunch' });
    expect(log.status).toBe(404);
    expect((await other.delete(`/api/saved-meals/${meal.id}`)).status).toBe(404);
    expect(SavedMealsResponse.parse((await owner.get('/api/saved-meals')).body).meals).toHaveLength(
      1,
    );
  });

  it('deletes a saved meal (and its items) but not the diary entries', async () => {
    const agent = await userWithBreakfast();
    const meal = SavedMeal.parse((await save(agent)).body);
    expect((await agent.delete(`/api/saved-meals/${meal.id}`)).status).toBe(204);
    expect(SavedMealsResponse.parse((await agent.get('/api/saved-meals')).body).meals).toEqual([]);
    expect((await agent.delete(`/api/saved-meals/${meal.id}`)).status).toBe(404);
    const day = await agent.get('/api/diary').query({ date: '2026-11-20' });
    expect(day.body.meals.breakfast.entries).toHaveLength(2);
  });

  it('validates ids and bodies', async () => {
    const agent = await userWithBreakfast();
    expect((await agent.delete('/api/saved-meals/ikke-et-id')).status).toBe(400);
    const meal = SavedMeal.parse((await save(agent)).body);
    expect(
      (await agent.post(`/api/saved-meals/${meal.id}/log`).send({ date: 'i dag', meal: 'lunch' }))
        .status,
    ).toBe(400);
  });
});
