import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ApiErrorBody,
  DiaryDay,
  EntriesResponse,
  FoodDetail,
  FoodSearchResponse,
  nutritionForGrams,
} from '@mundfuld/shared';
import { foodId, per100 } from '../../test/foods.js';
import { createTestApp, signUp } from '../../test/test-app.js';
import type { AppDb } from '../services/food-search.js';

let app: Express;
let db: AppDb;
let close: () => Promise<void>;
let rugbrod: string; // FoodID 1671
let leverpostej: string; // FoodID 1010
let kaffe: string; // FoodID 142

beforeAll(async () => {
  ({ app, db, close } = await createTestApp());
  rugbrod = await foodId(db, '1671');
  leverpostej = await foodId(db, '1010');
  kaffe = await foodId(db, '142');
}, 60_000);
afterAll(() => close());

const DATE = '2026-11-26';

async function newUser() {
  const { agent } = await signUp(app);
  return agent;
}

describe('POST /api/diary/entries + GET /api/diary', () => {
  it('saves entries with server-computed nutrition and sums the day', async () => {
    const agent = await newUser();
    await agent.put('/api/profile').send({ kcalTarget: 2000, proteinGTarget: null });
    const res = await agent.post('/api/diary/entries').send({
      date: DATE,
      meal: 'breakfast',
      items: [
        { foodId: rugbrod, grams: 90, unit: 'skive', unitCount: 2, logSource: 'search' },
        { foodId: leverpostej, grams: 30, logSource: 'search' },
      ],
    });
    expect(res.status).toBe(201);
    const { entries } = EntriesResponse.parse(res.body);
    expect(entries.map((e) => e.foodName)).toEqual([
      'Rugbrød, fuldkorn, industrifremstillet',
      'Leverpostej',
    ]);
    const bread = nutritionForGrams(per100('1671'), 90);
    expect(entries[0]?.nutrition).toEqual(bread);
    expect(entries[0]).toMatchObject({ unit: 'skive', unitCount: 2, grams: 90 });

    const day = DiaryDay.parse((await agent.get('/api/diary').query({ date: DATE })).body);
    const pate = nutritionForGrams(per100('1010'), 30);
    expect(day.meals.breakfast.entries).toHaveLength(2);
    expect(day.totals.kcal).toBe(bread.kcal + pate.kcal);
    expect(day.meals.lunch.entries).toEqual([]);
    expect(day.targets).toEqual({ kcal: 2000, protein: null });
  });

  it('ignores nutrition numbers sent by the client', async () => {
    const agent = await newUser();
    const res = await agent.post('/api/diary/entries').send({
      date: DATE,
      meal: 'lunch',
      items: [{ foodId: kaffe, grams: 250, logSource: 'search', kcal: 9999 }],
    });
    expect(EntriesResponse.parse(res.body).entries[0]?.nutrition.kcal).toBe(
      nutritionForGrams(per100('142'), 250).kcal,
    );
  });

  it('rejects an unknown food and invalid input', async () => {
    const agent = await newUser();
    const unknown = await agent.post('/api/diary/entries').send({
      date: DATE,
      meal: 'lunch',
      items: [{ foodId: '00000000-0000-4000-8000-000000000000', grams: 10, logSource: 'search' }],
    });
    expect(unknown.status).toBe(404);
    const bad = await agent
      .post('/api/diary/entries')
      .send({ date: DATE, meal: 'brunch', items: [] });
    expect(bad.status).toBe(400);
    expect(ApiErrorBody.parse(bad.body).error.code).toBe('VALIDATION_FAILED');
  });

  it('keeps users apart', async () => {
    const a = await newUser();
    const b = await newUser();
    await a.post('/api/diary/entries').send({
      date: DATE,
      meal: 'dinner',
      items: [{ foodId: kaffe, grams: 250, logSource: 'search' }],
    });
    const day = DiaryDay.parse((await b.get('/api/diary').query({ date: DATE })).body);
    expect(day.totals.kcal).toBe(0);
  });

  it('requires a valid date', async () => {
    const agent = await newUser();
    expect((await agent.get('/api/diary').query({ date: '26-11-2026' })).status).toBe(400);
  });
});

describe('PATCH / DELETE /api/diary/entries/:id', () => {
  async function oneEntry() {
    const agent = await newUser();
    const res = await agent.post('/api/diary/entries').send({
      date: DATE,
      meal: 'breakfast',
      items: [{ foodId: rugbrod, grams: 45, unit: 'skive', unitCount: 1, logSource: 'search' }],
    });
    return { agent, entry: EntriesResponse.parse(res.body).entries[0]! };
  }

  it('changes amount (recomputing nutrition) and moves to another meal', async () => {
    const { agent, entry } = await oneEntry();
    const res = await agent
      .patch(`/api/diary/entries/${entry.id}`)
      .send({ grams: 135, unitCount: 3, meal: 'lunch' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ grams: 135, unitCount: 3, meal: 'lunch' });
    expect(res.body.nutrition).toEqual(nutritionForGrams(per100('1671'), 135));
  });

  it('deletes an entry', async () => {
    const { agent, entry } = await oneEntry();
    expect((await agent.delete(`/api/diary/entries/${entry.id}`)).status).toBe(204);
    const day = DiaryDay.parse((await agent.get('/api/diary').query({ date: DATE })).body);
    expect(day.meals.breakfast.entries).toEqual([]);
  });

  it("cannot touch another user's entry", async () => {
    const { entry } = await oneEntry();
    const other = await newUser();
    expect((await other.patch(`/api/diary/entries/${entry.id}`).send({ grams: 1 })).status).toBe(
      404,
    );
    expect((await other.delete(`/api/diary/entries/${entry.id}`)).status).toBe(404);
  });
});

describe('POST /api/diary/copy', () => {
  it('copies a meal to another date as "repeat" with the same nutrition', async () => {
    const agent = await newUser();
    await agent.post('/api/diary/entries').send({
      date: '2026-11-25',
      meal: 'breakfast',
      items: [
        { foodId: rugbrod, grams: 90, logSource: 'search' },
        { foodId: kaffe, grams: 250, logSource: 'search' },
      ],
    });
    const res = await agent
      .post('/api/diary/copy')
      .send({ fromDate: '2026-11-25', toDate: DATE, meal: 'breakfast' });
    expect(res.status).toBe(201);
    const { entries } = EntriesResponse.parse(res.body);
    expect(entries).toHaveLength(2);
    expect(entries.every((e) => e.logSource === 'repeat' && e.date === DATE)).toBe(true);
    const yesterday = DiaryDay.parse(
      (await agent.get('/api/diary').query({ date: '2026-11-25' })).body,
    );
    const today = DiaryDay.parse((await agent.get('/api/diary').query({ date: DATE })).body);
    expect(today.totals).toEqual(yesterday.totals);
  });

  it('copying an empty meal does nothing', async () => {
    const agent = await newUser();
    const res = await agent
      .post('/api/diary/copy')
      .send({ fromDate: '2026-11-20', toDate: DATE, meal: 'snack' });
    expect(EntriesResponse.parse(res.body).entries).toEqual([]);
  });
});

describe('recent, favourites and food details', () => {
  it('lists recently logged foods, newest first and unique', async () => {
    const agent = await newUser();
    for (const id of [kaffe, rugbrod, kaffe]) {
      await agent.post('/api/diary/entries').send({
        date: DATE,
        meal: 'snack',
        items: [{ foodId: id, grams: 100, logSource: 'search' }],
      });
    }
    const res = FoodSearchResponse.parse((await agent.get('/api/foods/recent')).body);
    expect(res.items.map((i) => i.id)).toEqual([kaffe, rugbrod]);
  });

  it('adds and removes favourites', async () => {
    const agent = await newUser();
    expect((await agent.post('/api/favorites').send({ foodId: leverpostej })).status).toBe(204);
    await agent.post('/api/favorites').send({ foodId: leverpostej }); // idempotent
    let list = FoodSearchResponse.parse((await agent.get('/api/favorites')).body);
    expect(list.items.map((i) => i.name)).toEqual(['Leverpostej']);
    await agent.delete(`/api/favorites/${leverpostej}`);
    list = FoodSearchResponse.parse((await agent.get('/api/favorites')).body);
    expect(list.items).toEqual([]);
  });

  it('returns food details with specific units winning over generic ones', async () => {
    const agent = await newUser();
    await agent.post('/api/favorites').send({ foodId: rugbrod });
    const detail = FoodDetail.parse((await agent.get(`/api/foods/${rugbrod}`)).body);
    expect(detail.isFavorite).toBe(true);
    expect(detail.portionUnits).toEqual(
      expect.arrayContaining([
        { unit: 'skive', grams: 45 },
        { unit: 'spsk', grams: 15 },
      ]),
    );
    expect(detail.portionUnits.filter((u) => u.unit === 'skive')).toHaveLength(1);
  });

  it('404s for an unknown food', async () => {
    const agent = await newUser();
    expect((await agent.get('/api/foods/00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect((await agent.get('/api/foods/not-a-uuid')).status).toBe(404);
  });

  it('all diary routes need a session', async () => {
    for (const path of ['/api/diary?date=2026-11-26', '/api/foods/recent', '/api/favorites']) {
      expect((await request(app).get(path)).status).toBe(401);
    }
  });
});
