import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Express } from 'express';
import {
  ApiErrorBody,
  BarcodeProduct,
  EntriesResponse,
  FoodSearchResponse,
} from '@mundfuld/shared';
import { foods } from '../db/schema.js';
import type { AppDb } from '../services/food-search.js';
import { clearOffNotFoundMemory } from '../services/off-cache.js';
import type { OffClient } from '../services/off.js';
import { type FakeOffResponse, fixtureOffClient, offFixture } from '../../test/off.js';
import { createTestApp, signUp } from '../../test/test-app.js';

let app: Express;
let db: AppDb;
let close: () => Promise<void>;
let agent: Awaited<ReturnType<typeof signUp>>['agent'];
let calls: ReturnType<typeof fixtureOffClient>['calls'];

/** Lets each test steer the fake OFF without rebuilding the app. */
let override: (code: string) => FakeOffResponse | undefined = () => undefined;
let searchHits: unknown[] = [];

beforeAll(async () => {
  const fake = fixtureOffClient({
    override: (code) => override(code),
    get searchHits() {
      return searchHits;
    },
  } as Parameters<typeof fixtureOffClient>[0]);
  calls = fake.calls;
  const off: OffClient = fake.client;
  const t = await createTestApp({ off });
  ({ app, db, close } = t);
  ({ agent } = await signUp(app));
}, 60_000);

afterAll(async () => {
  await close();
});

beforeEach(() => {
  override = () => undefined;
  searchHits = [];
  calls.length = 0;
  clearOffNotFoundMemory();
});

const lookup = (code: string) => agent.get(`/api/foods/barcode/${code}`);

describe('GET /api/foods/barcode/:ean', () => {
  it('looks up OFF once, caches the product in foods and serves the cache afterwards', async () => {
    const res = await lookup('4016241030603');
    expect(res.status).toBe(200);
    const body = BarcodeProduct.parse(res.body);
    expect(body).toMatchObject({ barcode: '4016241030603', quantity: '450 g', complete: true });
    expect(body.food).toMatchObject({
      name: 'Skyr Natur',
      brand: 'Arla',
      source: 'off',
      per100g: { kcal: 60, protein: 10, carbs: 4, fat: 0.2, fiber: null, sugar: 4, salt: 0.14 },
    });
    expect(body.food.portionUnits).toContainEqual({ unit: 'pakke', grams: 450 });
    expect(calls).toHaveLength(1);

    const again = await lookup('4016241030603');
    expect(BarcodeProduct.parse(again.body).food.id).toBe(body.food.id);
    expect(calls).toHaveLength(1);

    const [row] = await db.select().from(foods).where(eq(foods.id, body.food.id));
    expect(row).toMatchObject({ source: 'off', sourceId: '4016241030603' });
    expect(row?.fetchedAt).toBeInstanceOf(Date);
  });

  it('stores OFF serving and pack sizes as units (photo fixture: Kærgården)', async () => {
    const body = BarcodeProduct.parse((await lookup('5760466904919')).body);
    expect(body.food).toMatchObject({ name: 'Kærgården', source: 'off' });
    expect(body.food.portionUnits).toEqual(
      expect.arrayContaining([
        { unit: 'portion', grams: 10 },
        { unit: 'pakke', grams: 200 },
      ]),
    );
  });

  it('makes the cached product findable in the normal live search', async () => {
    await lookup('5701975303701');
    const res = await agent.get('/api/foods/search').query({ q: 'bio-skyr' });
    const items = FoodSearchResponse.parse(res.body).items;
    expect(items[0]).toMatchObject({ name: 'Bio-Skyr natur', source: 'off' });
  });

  it('can be logged with logSource barcode', async () => {
    const { food } = BarcodeProduct.parse((await lookup('5701975303701')).body);
    const res = await agent.post('/api/diary/entries').send({
      date: '2026-11-26',
      meal: 'breakfast',
      items: [{ foodId: food.id, grams: 400, unit: 'pakke', unitCount: 1, logSource: 'barcode' }],
    });
    expect(res.status).toBe(201);
    const [entry] = EntriesResponse.parse(res.body).entries;
    expect(entry).toMatchObject({ logSource: 'barcode', source: 'off', grams: 400 });
    expect(entry?.nutrition.kcal).toBe(240);
  });

  it('rejects a code with a wrong check digit without calling OFF', async () => {
    const res = await lookup('4016241030604');
    expect(res.status).toBe(400);
    expect(ApiErrorBody.parse(res.body).error.code).toBe('INVALID_BARCODE');
    expect((await lookup('abc')).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('says the product is not in OFF (404 / status 0) and remembers it for a while', async () => {
    const res = await lookup('0000000000000');
    expect(res.status).toBe(404);
    expect(ApiErrorBody.parse(res.body).error.message).toBe(
      'Produktet findes ikke i Open Food Facts.',
    );
    await lookup('0000000000000');
    expect(calls).toHaveLength(1);
  });

  it('caches incomplete products but marks them; they cannot be logged', async () => {
    const base = offFixture('4016241030603')!;
    const product = base['product'] as Record<string, unknown>;
    const nutriments = { ...(product['nutriments'] as Record<string, unknown>) };
    delete nutriments['fat_100g'];
    override = (code) =>
      code === '5000000000005'
        ? { status: 200, body: { ...base, code, product: { ...product, code, nutriments } } }
        : undefined;
    const res = await lookup('5000000000005');
    const body = BarcodeProduct.parse(res.body);
    expect(body.complete).toBe(false);
    expect(body.food.per100g.fat).toBeNull();

    const save = await agent.post('/api/diary/entries').send({
      date: '2026-11-26',
      meal: 'snack',
      items: [{ foodId: body.food.id, grams: 100, logSource: 'barcode' }],
    });
    expect(save.status).toBe(400);
    expect(ApiErrorBody.parse(save.body).error.code).toBe('INCOMPLETE_NUTRITION');
  });

  it('refreshes a product older than 30 days', async () => {
    const first = BarcodeProduct.parse((await lookup('4016241030603')).body);
    await db
      .update(foods)
      .set({ fetchedAt: new Date(Date.now() - 31 * 24 * 3600 * 1000) })
      .where(eq(foods.id, first.food.id));
    calls.length = 0;
    const res = await lookup('4016241030603');
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
    const [row] = await db.select().from(foods).where(eq(foods.id, first.food.id));
    expect(Date.now() - row!.fetchedAt!.getTime()).toBeLessThan(60_000);
  });

  it('serves a stale product when OFF is busy', async () => {
    const first = BarcodeProduct.parse((await lookup('5701975303701')).body);
    await db
      .update(foods)
      .set({ fetchedAt: new Date(Date.now() - 40 * 24 * 3600 * 1000) })
      .where(eq(foods.id, first.food.id));
    override = () => ({ status: 503 });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await lookup('5701975303701');
    warn.mockRestore();
    expect(res.status).toBe(200);
    expect(BarcodeProduct.parse(res.body).food.id).toBe(first.food.id);
  });

  it('answers OFF_BUSY (503) with nothing cached', async () => {
    override = () => ({ status: 429 });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await lookup('5000000000012');
    warn.mockRestore();
    expect(res.status).toBe(503);
    expect(ApiErrorBody.parse(res.body).error).toEqual({
      code: 'OFF_BUSY',
      message: 'Prøv igen om et øjeblik.',
    });
  });

  it('requires login', async () => {
    const { default: request } = await import('supertest');
    expect((await request(app).get('/api/foods/barcode/4016241030603')).status).toBe(401);
  });
});

describe('GET /api/foods/search/off', () => {
  it('searches OFF on request, caches the hits and returns them as foods', async () => {
    searchHits = [
      { ...(offFixture('5701975303701')!['product'] as object), code: '5000000000029' },
    ];
    const res = await agent.get('/api/foods/search/off').query({ q: 'bio skyr' });
    expect(res.status).toBe(200);
    const [item] = FoodSearchResponse.parse(res.body).items;
    expect(item).toMatchObject({ name: 'Bio-Skyr natur', source: 'off', per100g: { kcal: 60 } });
    const [row] = await db.select().from(foods).where(eq(foods.sourceId, '5000000000029'));
    expect(row?.id).toBe(item?.id);
  });

  it('needs at least 2 characters', async () => {
    expect((await agent.get('/api/foods/search/off').query({ q: 'a' })).status).toBe(400);
  });
});
