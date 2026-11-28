import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ProteinSuggestions } from '@mundfuld/shared';
import { foods } from '../db/schema.js';
import { foodId } from '../../test/foods.js';
import { createTestApp, signUp } from '../../test/test-app.js';
import type { AppDb } from '../services/food-search.js';
import { MIN_PROTEIN_PER_KCAL, fitPortion } from '../services/suggestions.js';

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

/** Real FCDB rows (exported from Neon) for the everyday high-protein foods. */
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
  await db.insert(foods).values(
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
  );
}, 60_000);
afterAll(() => close());

const DATE = '2026-11-28';

async function user(opts: { kcal: number | null; protein: number | null; beta?: string[] }) {
  const { agent } = await signUp(app);
  await agent.put('/api/profile').send({ kcalTarget: opts.kcal, proteinGTarget: opts.protein });
  await agent.patch('/api/profile').send({ betaFeatures: opts.beta ?? ['whatsMissing'] });
  return agent;
}

async function eat(agent: Awaited<ReturnType<typeof user>>, sourceId: string, grams: number) {
  const res = await agent.post('/api/diary/entries').send({
    date: DATE,
    meal: 'lunch',
    items: [{ foodId: await foodId(db, sourceId), grams, logSource: 'search' }],
  });
  expect(res.status).toBe(201);
}

async function suggestions(agent: Awaited<ReturnType<typeof user>>) {
  const res = await agent.get('/api/suggestions/protein').query({ date: DATE });
  expect(res.status).toBe(200);
  return ProteinSuggestions.parse(res.body);
}

describe('GET /api/suggestions/protein (beta "whatsMissing")', () => {
  it('needs a session and the beta switch', async () => {
    expect((await request(app).get(`/api/suggestions/protein?date=${DATE}`)).status).toBe(401);
    const agent = await user({ kcal: 2000, protein: 120, beta: [] });
    expect((await agent.get(`/api/suggestions/protein?date=${DATE}`)).status).toBe(403);
    expect((await agent.get('/api/suggestions/protein?date=igår')).status).toBe(400);
  });

  it('suggests high protein per kcal foods from FCDB that fit the kcal left, favourites first', async () => {
    const agent = await user({ kcal: 2000, protein: 120 });
    await eat(agent, '1671', 90); // rugbrød
    // A favourite with much protein per kcal is suggested; leverpostej (little protein) is not.
    await agent.post('/api/favorites').send({ foodId: await foodId(db, '1693') }); // skyr
    await agent.post('/api/favorites').send({ foodId: await foodId(db, '1010') }); // leverpostej
    const out = await suggestions(agent);
    expect(out.status).toBe('suggestions');
    expect(out.proteinLeft).toBeCloseTo(120 - 4.9, 0);
    expect(out.kcalLeft).toBeCloseTo(2000 - 178, 0);
    const [first, ...rest] = out.suggestions;
    expect(first).toMatchObject({ favorite: true, grams: 100 });
    expect(first?.food.name).toBe('Skyr, 0.2 % fedt');
    expect(out.suggestions.filter((s) => s.favorite)).toHaveLength(1);
    expect(rest).toHaveLength(3);
    expect(rest.every((s) => !s.favorite && s.food.source === 'fcdb')).toBe(true);
    // Sorted by protein per kcal, numbers straight from the food.
    const ppk = rest.map((s) => (s.food.per100g.protein ?? 0) / (s.food.per100g.kcal ?? 1));
    expect([...ppk].sort((a, b) => b - a)).toEqual(ppk);
    expect(ppk.every((x) => x >= MIN_PROTEIN_PER_KCAL)).toBe(true);
    for (const s of out.suggestions) {
      const kcal = ((s.food.per100g.kcal ?? 0) * s.grams) / 100;
      expect(s.kcal).toBeCloseTo(kcal, 0);
    }
    // No duplicate of the favourite among the FCDB suggestions.
    expect(rest.some((s) => s.food.name === 'Skyr, 0.2 % fedt')).toBe(false);
  });

  it('shrinks portions to the kcal left and never suggests more than fits', async () => {
    const agent = await user({ kcal: 1200, protein: 120 });
    await eat(agent, '148', 330); // ost: about 1084 kcal
    const out = await suggestions(agent);
    const left = out.kcalLeft ?? 0;
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(120);
    expect(out.suggestions.length).toBeGreaterThan(0);
    for (const s of out.suggestions) expect(s.kcal).toBeLessThanOrEqual(left);
  });

  it('no kcal left → no suggestions (never a nudge to eat less)', async () => {
    const agent = await user({ kcal: 1200, protein: 120 });
    await eat(agent, '148', 400); // ost: over the target
    const out = await suggestions(agent);
    expect(out).toMatchObject({ status: 'no_room', suggestions: [] });
  });

  it('says when the protein target is reached or missing', async () => {
    const reached = await user({ kcal: 2000, protein: 20 });
    await eat(reached, '1693', 200); // skyr: 21.6 g protein
    expect((await suggestions(reached)).status).toBe('reached');
    const none = await user({ kcal: 2000, protein: null });
    expect((await suggestions(none)).status).toBe('no_target');
  });

  it('without a kcal target, suggests usual portions', async () => {
    const agent = await user({ kcal: null, protein: 100 });
    const out = await suggestions(agent);
    expect(out.kcalLeft).toBeNull();
    expect(out.suggestions).toHaveLength(3);
  });

  it('counts what the watch burned with beta "garmin"', async () => {
    const agent = await user({ kcal: 1200, protein: 120, beta: ['whatsMissing', 'garmin'] });
    await eat(agent, '148', 400);
    expect((await suggestions(agent)).status).toBe('no_room');
    const run = {
      date: DATE,
      startedAt: '2026-11-28T07:00:00.000Z',
      sport: 'running',
      durationS: 1800,
      kcal: 400,
    };
    expect((await agent.post('/api/activities').send({ activities: [run] })).status).toBe(201);
    const out = await suggestions(agent);
    expect(out.status).toBe('suggestions');
    expect(out.kcalLeft).toBeGreaterThan(200);
  });
});

describe('fitPortion', () => {
  const skyr = {
    id: 'x',
    name: 'Skyr, 0.2 % fedt',
    source: 'fcdb' as const,
    brand: null,
    category: null,
    per100g: { kcal: 60.9, protein: 10.775, carbs: 4, fat: 0.2, fiber: 0, sugar: 4, salt: 0.1 },
    score: 1,
  };
  it('keeps the portion when it fits, shrinks to 5 g steps, drops below half', () => {
    expect(fitPortion(skyr, 200, null, false)?.grams).toBe(200);
    expect(fitPortion(skyr, 200, 500, false)?.grams).toBe(200);
    expect(fitPortion(skyr, 200, 100, false)?.grams).toBe(160);
    expect(fitPortion(skyr, 200, 50, false)).toBeNull();
  });
});
