import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type ParseToolItem, nutritionForGrams } from '@mundfuld/shared';
import { foods } from '../db/schema.js';
import { foodId, per100 } from '../../test/foods.js';
import { createTestDb } from '../../test/test-db.js';
import type { AppDb, FoodHit } from './food-search.js';
import { isRelated, matchItem, matchScore, normalizeName, resolveGrams } from './food-match.js';

let db: AppDb;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  // A copy of FCDB 1010 Leverpostej with protein removed: incomplete foods are never proposed.
  const p = per100('1010');
  await db.insert(foods).values({
    source: 'fcdb',
    sourceId: 'test-incomplete',
    nameDa: 'Leverpostej, uden proteindata',
    kcal100g: p.kcal,
    protein100g: null,
    carbs100g: p.carbs,
    fat100g: p.fat,
  });
}, 60_000);
afterAll(() => close());

const item = (over: Partial<ParseToolItem>): ParseToolItem => ({
  name_da: 'rugbrød',
  grams: 90,
  confidence: 'high',
  ...over,
});

function hit(name: string, score: number, exact = false): FoodHit {
  const per100g = { kcal: 1, protein: 1, carbs: 1, fat: 1, fiber: null, sugar: null, salt: null };
  return {
    exact,
    food: { id: name, name, source: 'fcdb', brand: null, category: null, per100g, score },
  };
}

describe('matchScore', () => {
  it('keeps exact and same-head matches high', () => {
    expect(matchScore('rugbrød', hit('Rugbrød, fuldkorn, industrifremstillet', 1, true))).toBe(1);
    expect(matchScore('rugbrød', hit('Rugbrød, lyst', 0.6))).toBe(0.8);
    expect(matchScore('pasta', hit('Pasta kogt', 1))).toBeCloseTo(0.9);
  });

  it('pushes compounds and phrases below the review threshold (no FCDB frikadeller)', () => {
    expect(matchScore('frikadelle', hit('Fiskefrikadelle', 0.818))).toBeLessThan(0.45);
    expect(
      matchScore('frikadelle', hit('Sandwich med frikadelle, salat og dressing, fastfood', 1)),
    ).toBeLessThan(0.45);
    expect(matchScore('sovs', hit('Grisekød i karrysovs, dybfrost', 0.6))).toBeLessThan(0.45);
    expect(matchScore('flæskesteg', hit('Flæskesvær, snacks', 0.667))).toBeLessThan(0.45);
  });

  it('tells related foods from substitutes', () => {
    expect(isRelated('mælk, let', 'Letmælk, konventionel (ikke-økologisk)')).toBe(true);
    expect(isRelated('hamburger', 'Burger')).toBe(true);
    expect(isRelated('frikadelle', 'Kødboller, uspec.')).toBe(false);
  });

  it('normalizes accents but keeps æ and ø', () => {
    expect(normalizeName('  Crème  Fraîche ')).toBe('creme fraiche');
    expect(normalizeName('Rugbrød, Æble')).toBe('rugbrød, æble');
  });
});

describe('resolveGrams', () => {
  const units = [
    { unit: 'skive', grams: 45 },
    { unit: 'spsk', grams: 15 },
  ];
  it('uses unit_count × unit grams when the unit is known', () => {
    expect(resolveGrams(item({ unit: 'skive', unit_count: 2, grams: 80 }), units)).toBe(90);
    expect(resolveGrams(item({ unit: 'spsk', unit_count: 1.5, grams: 10 }), units)).toBe(22.5);
  });
  it("falls back to Claude's grams otherwise", () => {
    expect(resolveGrams(item({ unit: 'kop', unit_count: 1, grams: 250 }), units)).toBe(250);
    expect(resolveGrams(item({ unit: 'g', unit_count: 30, grams: 30 }), units)).toBe(30);
    expect(resolveGrams(item({ grams: 33.333 }), units)).toBe(33.3);
  });
});

describe('matchItem', () => {
  it('matches "rugbrød" to the default FCDB food and computes grams from the unit', async () => {
    const result = await matchItem(db, item({ unit: 'skive', unit_count: 2, grams: 80 }));
    expect(result.match?.foodId).toBe(await foodId(db, '1671'));
    expect(result.match?.name).toBe('Rugbrød, fuldkorn, industrifremstillet');
    expect(result.quantity).toEqual({ grams: 90, unit: 'skive', unitCount: 2 });
    expect(result.match?.computed).toEqual(nutritionForGrams(per100('1671'), 90));
    expect(result.needsReview).toBe(false);
    expect(result.alternatives.length).toBeGreaterThan(0);
    expect(result.alternatives.length).toBeLessThanOrEqual(5);
    expect(result.alternatives.map((a) => a.name)).toContain('Rugbrød, lyst');
  });

  it('never proposes foods with incomplete nutrition', async () => {
    const result = await matchItem(db, item({ name_da: 'leverpostej', grams: 30 }));
    expect(result.match?.name).toBe('Leverpostej');
    const names = [result.match, ...result.alternatives].map((c) => c?.name);
    expect(names).not.toContain('Leverpostej, uden proteindata');
  });

  it('uses search_terms when the name is unknown', async () => {
    const result = await matchItem(
      db,
      item({ name_da: 'mælk, let', search_terms: ['letmælk', 'mælk'], grams: 20 }),
    );
    expect(result.match?.name).toBe('Letmælk, konventionel (ikke-økologisk)');
    expect(result.needsReview).toBe(false);
  });

  it('never makes an unrelated search-term hit a confident match', async () => {
    const result = await matchItem(
      db,
      item({ name_da: 'frikadelle', search_terms: ['leverpostej'], grams: 140 }),
    );
    expect(result.match?.name).toBe('Leverpostej');
    expect(result.match?.score).toBeLessThan(0.45);
    expect(result.needsReview).toBe(true);
  });

  it('ignores odd unit counts such as 200 ml', async () => {
    const result = await matchItem(
      db,
      item({
        name_da: 'mælk, let',
        search_terms: ['letmælk'],
        unit: 'ml',
        unit_count: 200,
        grams: 200,
      }),
    );
    expect(result.quantity).toEqual({ grams: 200 });
  });

  it('flags low AI confidence and missing matches for review', async () => {
    expect((await matchItem(db, item({ confidence: 'low' }))).needsReview).toBe(true);
    const none = await matchItem(db, item({ name_da: 'frikadelle', grams: 140 }));
    expect(none.match).toBeNull();
    expect(none.needsReview).toBe(true);
    expect(none.quantity.grams).toBe(140);
  });
});
