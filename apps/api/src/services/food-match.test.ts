import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type ParseToolItem, nutritionForGrams } from '@mundfuld/shared';
import { foods, portionUnits } from '../db/schema.js';
import { foodId, per100 } from '../../test/foods.js';
import { createTestDb } from '../../test/test-db.js';
import type { AppDb, FoodHit } from './food-search.js';
import {
  MIN_ALTERNATIVE_SCORE,
  MIN_MATCH_SCORE,
  type Ranked,
  isRelated,
  matchItem,
  matchScore,
  normalizeName,
  resolveGrams,
  selectCandidates,
  sharesToken,
} from './food-match.js';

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
  // Generic units from data/portion-units.da.csv (not in the shared test DB).
  await db.insert(portionUnits).values([
    { foodId: null, unit: 'kop', grams: 250 },
    { foodId: null, unit: 'glas', grams: 200 },
  ]);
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

describe('selectCandidates', () => {
  let order = 0;
  const ranked = (name: string, score: number, over: Partial<Ranked> = {}): Ranked => ({
    food: hit(name, score).food,
    score,
    order: order++,
    viaName: true,
    substitute: false,
    ...over,
  });

  it('weak or unrelated best candidates are alternatives, not the match', () => {
    // Scores as matchScore gives them for the M4 review findings.
    const cases: [string, Ranked][] = [
      [
        'flæskesteg',
        ranked('Flæskesvær, snacks', matchScore('flæskesteg', hit('Flæskesvær, snacks', 0.667))),
      ],
      ['snickers', ranked('Flødeskumskage', 0.35)],
      ['frikadeller', ranked('Sandwich med frikadelle, salat og dressing, fastfood', 0.4)],
      ['brun sovs', ranked('Soja sauce', 0.4, { viaName: false, substitute: true })],
    ];
    for (const [name, best] of cases) {
      const { match, alternatives } = selectCandidates(name, [best]);
      expect(match, name).toBeNull();
      if (best.score >= MIN_ALTERNATIVE_SCORE && best.viaName) {
        expect(alternatives[0]?.food.name, name).toBe(best.food.name);
      }
    }
  });

  it('keeps related and strong candidates as the match', () => {
    const rugbrod = ranked('Rugbrød, fuldkorn, industrifremstillet', 1);
    const lyst = ranked('Rugbrød, lyst', 0.8);
    expect(selectCandidates('rugbrød', [rugbrod, lyst])).toEqual({
      match: rugbrod,
      alternatives: [lyst],
    });
    // Related but weak: still the match (flagged for review).
    const pasta = ranked('Pasta kogt', 0.42);
    expect(selectCandidates('pasta', [pasta]).match).toBe(pasta);
  });

  it('drops noise below 0.3 and search_terms-only hits without a shared word', () => {
    const lever = ranked('Leverpostej', 1);
    const vand = ranked('Vand, postevand', 0.38, { viaName: false, substitute: true });
    const low = ranked('Leverpølse, pålæg', 0.25);
    expect(selectCandidates('leverpostej', [lever, vand, low]).alternatives).toEqual([]);
    const olie = ranked('Olivenolie', 0.35, { viaName: false, substitute: true });
    expect(selectCandidates('øl', [olie])).toEqual({ match: null, alternatives: [] });
    expect(MIN_MATCH_SCORE).toBe(0.4);
  });

  it('sharesToken also looks inside compounds', () => {
    expect(sharesToken('mælk, let', 'Letmælk, konventionel (ikke-økologisk)')).toBe(true);
    expect(sharesToken('leverpostej', 'Vand, postevand')).toBe(false);
    expect(sharesToken('øl', 'Olivenolie')).toBe(false);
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
  it('applies a generic kop/glas only when Claude’s grams are within ±40 %', () => {
    // Generic rows as in data/portion-units.da.csv (portion sizes, not nutrition).
    const generic = [
      { unit: 'kop', grams: 250, generic: true },
      { unit: 'glas', grams: 200, generic: true },
    ];
    expect(resolveGrams(item({ unit: 'kop', unit_count: 1, grams: 90 }), generic)).toBe(90);
    expect(resolveGrams(item({ unit: 'kop', unit_count: 1, grams: 240 }), generic)).toBe(250);
    expect(resolveGrams(item({ unit: 'glas', unit_count: 2, grams: 300 }), generic)).toBe(400);
    expect(resolveGrams(item({ unit: 'glas', unit_count: 2, grams: 200 }), generic)).toBe(200);
    // A food-specific kop always applies.
    const specific = [{ unit: 'kop', grams: 90, generic: false }];
    expect(resolveGrams(item({ unit: 'kop', unit_count: 2, grams: 400 }), specific)).toBe(180);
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

  it('never proposes an unrelated search-term hit that shares no word with the name', async () => {
    const result = await matchItem(
      db,
      item({ name_da: 'frikadelle', search_terms: ['leverpostej'], grams: 140 }),
    );
    expect(result.match).toBeNull();
    expect(result.alternatives.map((a) => a.name)).not.toContain('Leverpostej');
    expect(result.needsReview).toBe(true);
  });

  it('keeps search-term hits that share a word with the name, but not as the match', async () => {
    // "pålæg" is in "Leverpølse, pålæg" and "Paté, pålæg"; found only through search_terms.
    const result = await matchItem(
      db,
      item({ name_da: 'pålæg', search_terms: ['leverpølse', 'paté'], grams: 20 }),
    );
    const names = [result.match?.name, ...result.alternatives.map((a) => a.name)];
    expect(names.some((n) => n?.includes('pålæg'))).toBe(true);
    expect(names).not.toContain('Leverpostej');
  });

  it('keeps Claude’s grams for a generic kop of a solid food ("en kop havregryn")', async () => {
    const havregryn = await matchItem(
      db,
      item({ name_da: 'havregryn', unit: 'kop', unit_count: 1, grams: 90 }),
    );
    expect(havregryn.quantity).toEqual({ grams: 90, unit: 'kop', unitCount: 1 });
    // A kop of coffee is close to the generic 250 g, so the unit applies.
    const kaffe = await matchItem(
      db,
      item({ name_da: 'kaffe', unit: 'kop', unit_count: 2, grams: 480 }),
    );
    expect(kaffe.match?.name).toBe('Kaffe, drikkeklar');
    expect(kaffe.quantity).toEqual({ grams: 500, unit: 'kop', unitCount: 2 });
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
