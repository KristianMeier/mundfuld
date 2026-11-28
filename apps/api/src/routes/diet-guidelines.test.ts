import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BarcodeProduct,
  DIET_GUIDELINE_KEYS,
  DietGuidelinesWeek,
  JUICE_MAX_GRAMS_PER_DAY,
  addIsoDays,
} from '@mundfuld/shared';
import { foods } from '../db/schema.js';
import { insertDemoFoods } from '../../test/demo-foods.js';
import { foodId } from '../../test/foods.js';
import { createTestApp, signUp } from '../../test/test-app.js';
import { guidelineBucket, summarizeWeek } from '../services/diet-guidelines.js';
import type { AppDb } from '../services/food-search.js';

type FixtureFood = {
  source_id: string;
  name_da: string;
  name_en: string | null;
  category: string | null;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  sugar: number | null;
  salt: number | null;
};

/** Real FCDB rows (protein-foods.json adds legumes, lean fish and cheese to the demo foods). */
const proteinFoods = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../test/fixtures/protein-foods.json', import.meta.url)),
    'utf8',
  ),
) as { foods: FixtureFood[] };

let app: Express;
let db: AppDb;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ app, db, close } = await createTestApp());
  await insertDemoFoods(db);
  await db
    .insert(foods)
    .values(
      proteinFoods.foods.map((f) => ({
        source: 'fcdb',
        sourceId: f.source_id,
        nameDa: f.name_da,
        nameEn: f.name_en,
        category: f.category,
        kcal100g: f.kcal,
        protein100g: f.protein,
        carbs100g: f.carbs,
        fat100g: f.fat,
        fiber100g: f.fiber,
        sugar100g: f.sugar,
        salt100g: f.salt,
      })),
    )
    .onConflictDoNothing();
}, 60_000);
afterAll(() => close());

const MONDAY = '2026-11-23';

async function user(beta: string[] = ['dietGuidelines']) {
  const { agent } = await signUp(app);
  await agent.patch('/api/profile').send({ betaFeatures: beta });
  return agent;
}
type Agent = Awaited<ReturnType<typeof user>>;

async function eat(agent: Agent, date: string, items: [sourceId: string, grams: number][]) {
  const res = await agent.post('/api/diary/entries').send({
    date,
    meal: 'lunch',
    items: await Promise.all(
      items.map(async ([sourceId, grams]) => ({
        foodId: await foodId(db, sourceId),
        grams,
        logSource: 'search',
      })),
    ),
  });
  expect(res.status).toBe(201);
}

async function week(agent: Agent, date = MONDAY) {
  const res = await agent.get('/api/diet-guidelines').query({ week: date });
  expect(res.status).toBe(200);
  return DietGuidelinesWeek.parse(res.body);
}

const byKey = (w: DietGuidelinesWeek) => Object.fromEntries(w.guidelines.map((g) => [g.key, g]));

describe('FCDB food group → guideline mapping', () => {
  const fcdb = (sourceId: string, category: string) => ({ source: 'fcdb', sourceId, category });
  it('maps real FCDB groups and the documented exceptions', () => {
    expect(guidelineBucket(fcdb('24', 'Rod- og knoldgrøntsager'))).toBe('vegetables'); // gulerod
    expect(guidelineBucket(fcdb('801', 'Rod- og knoldgrøntsager'))).toBeNull(); // kartoffel
    expect(guidelineBucket(fcdb('2', 'Kernefrugt'))).toBe('fruit'); // æble
    expect(guidelineBucket(fcdb('1863', 'Frugtjuice, frugtsaft og smoothies'))).toBe('juice');
    // Saft concentrate in the same group is not juice.
    expect(guidelineBucket(fcdb('1874', 'Frugtjuice, frugtsaft og smoothies'))).toBeNull();
    expect(guidelineBucket(fcdb('1807', 'Konserves af bælgplanter'))).toBe('legumes'); // linser
    expect(guidelineBucket(fcdb('680', 'Konserves af bælgplanter'))).toBe('vegetables'); // grønne bønner
    expect(guidelineBucket(fcdb('1806', 'Frosne bælgplanter'))).toBe('legumes'); // edamame
    expect(guidelineBucket(fcdb('1658', 'Fed fisk'))).toBe('fattyFish'); // laks
    expect(guidelineBucket(fcdb('960', 'Fiskeprodukter'))).toBe('fattyFish'); // makrel i tomat
    expect(guidelineBucket(fcdb('727', 'Fiskeprodukter'))).toBe('fish'); // torsk
    expect(guidelineBucket(fcdb('1158', 'Pålægsvarer'))).toBe('meat'); // rullepølse
    expect(guidelineBucket(fcdb('1091', 'Høns og kylling'))).toBe('meat');
    expect(guidelineBucket(fcdb('12', 'Syrnede mælkeprodukter'))).toBe('dairy');
    expect(guidelineBucket(fcdb('152', 'Usyrnede mælkeprodukter'))).toBeNull(); // fløde 50 %
    expect(guidelineBucket(fcdb('148', 'Fast løbeost'))).toBe('cheese');
    expect(guidelineBucket(fcdb('864', 'Nødder'))).toBe('nuts');
    // Composite dishes, bread and eggs never count.
    expect(guidelineBucket(fcdb('1646', 'Pizza'))).toBeNull();
    expect(guidelineBucket(fcdb('1671', 'Brød'))).toBeNull();
    expect(guidelineBucket(fcdb('1664', 'Friske æg'))).toBeNull();
    // Only FCDB foods have a group we trust.
    expect(guidelineBucket({ source: 'off', sourceId: '1', category: 'Kernefrugt' })).toBeNull();
  });

  it('caps juice at 100 g per day and estimates weekly guidelines from the logged days', () => {
    const rows = [0, 1, 2, 3].flatMap((i) => [
      {
        date: addIsoDays(MONDAY, i),
        grams: 300,
        ...fcdb('1863', 'Frugtjuice, frugtsaft og smoothies'),
      },
      { date: addIsoDays(MONDAY, i), grams: 100, ...fcdb('1658', 'Fed fisk') },
    ]);
    const w = summarizeWeek(MONDAY, addIsoDays(MONDAY, 6), rows);
    const g = byKey(w);
    expect(g['vegetablesFruit']).toMatchObject({ value: JUICE_MAX_GRAMS_PER_DAY, per: 'day' });
    // 400 g fatty fish over 4 logged days = 100 g/day ≈ 700 g for a whole week; also fish.
    expect(g['fattyFish']).toMatchObject({ weekGrams: 400, value: 700, amount: 200, per: 'week' });
    expect(g['fish']).toMatchObject({ weekGrams: 400, value: 700, amount: 350 });
  });
});

describe('GET /api/diet-guidelines (beta "dietGuidelines")', () => {
  it('needs a session, the beta switch and a valid date', async () => {
    expect((await request(app).get(`/api/diet-guidelines?week=${MONDAY}`)).status).toBe(401);
    const off = await user([]);
    expect((await off.get(`/api/diet-guidelines?week=${MONDAY}`)).status).toBe(403);
    const on = await user();
    expect((await on.get('/api/diet-guidelines?week=sidste-uge')).status).toBe(400);
  });

  it('says nothing with fewer than 4 logged days', async () => {
    const agent = await user();
    for (let i = 0; i < 3; i++) await eat(agent, addIsoDays(MONDAY, i), [['2', 150]]);
    const w = await week(agent);
    expect(w).toMatchObject({
      loggedDays: 3,
      enough: false,
      guidelines: [],
      vegetablesPerDay: null,
    });
  });

  it('sums grams per guideline from the diary, Monday to Sunday', async () => {
    const agent = await user();
    // Four logged days (Mon–Thu), real FCDB foods.
    for (let i = 0; i < 4; i++) {
      await eat(agent, addIsoDays(MONDAY, i), [
        ['24', 100], // gulerod → vegetables
        ['2', 150], // æble → fruit
        ['801', 200], // kartoffel, kogt → not counted
        ['1807', 50], // linser → legumes
        ['33', 250], // letmælk → dairy
        ['148', 20], // ost → cheese
        ['1671', 100], // rugbrød, fuldkorn → wholegrain cannot be computed
      ]);
    }
    await eat(agent, MONDAY, [
      ['1658', 125], // laks → fatty fish (and fish)
      ['727', 100], // torsk, stegt → fish
      ['1611', 150], // hakket oksekød → meat
      ['864', 30], // peanuts → nuts
      ['1646', 300], // pizza → not counted
    ]);
    // Outside the week: not counted.
    await eat(agent, addIsoDays(MONDAY, 7), [['1658', 500]]);

    // Any day in the week gives the same Monday–Sunday.
    const w = await week(agent, addIsoDays(MONDAY, 4));
    expect(w).toMatchObject({ from: MONDAY, to: addIsoDays(MONDAY, 6), loggedDays: 4 });
    expect(w.enough).toBe(true);
    expect(w.guidelines.map((g) => g.key)).toEqual([...DIET_GUIDELINE_KEYS]);
    const g = byKey(w);
    expect(g['vegetablesFruit']).toMatchObject({ weekGrams: 1000, value: 250, amount: 600 });
    expect(w.vegetablesPerDay).toBe(100);
    expect(g['legumes']).toMatchObject({ weekGrams: 200, value: 50, amount: 100 });
    expect(g['dairy']).toMatchObject({ weekGrams: 1000, value: 250, amount: 250 });
    expect(g['cheese']).toMatchObject({ weekGrams: 80, value: 20, amount: 20 });
    expect(g['nuts']).toMatchObject({ weekGrams: 30, value: 8, amount: 30 });
    // Weekly guidelines: grams per logged day × 7.
    expect(g['fish']).toMatchObject({ weekGrams: 225, value: 394, amount: 350, per: 'week' });
    expect(g['fattyFish']).toMatchObject({ weekGrams: 125, value: 219, amount: 200 });
    expect(g['meat']).toMatchObject({ weekGrams: 150, value: 263, amount: 350 });
    expect(w.excluded).toEqual({ entries: 0, grams: 0 });
  });

  it('leaves out Open Food Facts items and says how many', async () => {
    const agent = await user();
    const product = BarcodeProduct.parse(
      (await agent.get('/api/foods/barcode/5701975303701')).body,
    );
    for (let i = 0; i < 4; i++) await eat(agent, addIsoDays(MONDAY, i), [['12', 200]]);
    const res = await agent.post('/api/diary/entries').send({
      date: MONDAY,
      meal: 'snack',
      items: [{ foodId: product.food.id, grams: 150, logSource: 'barcode' }],
    });
    expect(res.status).toBe(201);
    const w = await week(agent);
    expect(w.excluded).toEqual({ entries: 1, grams: 150 });
    expect(byKey(w)['dairy']).toMatchObject({ weekGrams: 800, value: 200 });
  });
});
