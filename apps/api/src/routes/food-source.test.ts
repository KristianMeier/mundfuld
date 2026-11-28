import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BarcodeProduct, FoodSourceInfo } from '@mundfuld/shared';
import { foodId } from '../../test/foods.js';
import { createTestApp, signUp } from '../../test/test-app.js';
import type { AppDb } from '../services/food-search.js';

let app: Express;
let db: AppDb;
let close: () => Promise<void>;
let agent: Awaited<ReturnType<typeof signUp>>['agent'];

beforeAll(async () => {
  ({ app, db, close } = await createTestApp());
  ({ agent } = await signUp(app));
}, 60_000);
afterAll(() => close());

describe('GET /api/foods/:id/source (beta "sources")', () => {
  it('cites FCDB with FoodID, food group, version and DOI', async () => {
    const id = await foodId(db, '1010');
    const res = await agent.get(`/api/foods/${id}/source`);
    expect(res.status).toBe(200);
    const info = FoodSourceInfo.parse(res.body);
    expect(info).toMatchObject({
      foodId: id,
      name: 'Leverpostej',
      source: 'fcdb',
      fcdb: {
        foodId: '1010',
        foodGroup: 'Pålægsvarer',
        version: '6.1',
        doiUrl: 'https://doi.org/10.11583/DTU.32312844',
      },
      off: null,
    });
    expect(info.per100g.kcal).toBe(237.467);
  });

  it('shows barcode, product page and lookup time for an Open Food Facts product; missing values stay null', async () => {
    const lookup = await agent.get('/api/foods/barcode/5701975303701');
    expect(lookup.status).toBe(200);
    const product = BarcodeProduct.parse(lookup.body);
    const res = await agent.get(`/api/foods/${product.food.id}/source`);
    expect(res.status).toBe(200);
    const info = FoodSourceInfo.parse(res.body);
    expect(info.source).toBe('off');
    expect(info.fcdb).toBeNull();
    expect(info.off).toMatchObject({
      barcode: '5701975303701',
      productUrl: 'https://world.openfoodfacts.org/product/5701975303701',
    });
    expect(Date.parse(info.off?.fetchedAt ?? '')).not.toBeNaN();
    // The fixture has no fibre value: it must not turn into 0.
    expect(info.per100g.fiber).toBeNull();
  });

  it('answers 404 for an unknown or malformed id and needs a session', async () => {
    expect((await agent.get('/api/foods/00000000-0000-4000-8000-000000000000/source')).status).toBe(
      404,
    );
    expect((await agent.get('/api/foods/abc/source')).status).toBe(404);
    const id = await foodId(db, '1010');
    expect((await request(app).get(`/api/foods/${id}/source`)).status).toBe(401);
  });
});
