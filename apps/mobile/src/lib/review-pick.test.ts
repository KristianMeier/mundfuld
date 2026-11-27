import type { FoodCandidate, FoodDetail } from '@mundfuld/shared';
import { applyPick, candidateFromPick, rowFromPick, type ReviewRow } from './review';

const leverpostej: FoodDetail = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Leverpostej',
  source: 'fcdb',
  brand: null,
  category: 'Pålægsvarer',
  per100g: {
    kcal: 237.467,
    protein: 11.267,
    carbs: 4.7,
    fat: 19.2,
    fiber: 0.4,
    sugar: 3.7,
    salt: 1.795,
  },
  portionUnits: [{ unit: 'skive', grams: 17.5 }],
  isFavorite: false,
};
const old: FoodCandidate = {
  foodId: '22222222-2222-4222-8222-222222222222',
  name: 'Leverpostej, fedtreduceret',
  source: 'fcdb',
  score: 0.5,
  per100g: { kcal: 180, protein: 12, carbs: 5, fat: 12 },
  computed: { kcal: 54, protein: 3.6, carbs: 1.5, fat: 3.6 },
};
const picked = { food: leverpostej, grams: 35, unit: 'skive', unitCount: 2 };

describe('"Søg selv" in the review', () => {
  it('turns the picked food into a candidate with only the four macros', () => {
    const c = candidateFromPick(picked);
    expect(c).toMatchObject({ foodId: leverpostej.id, name: 'Leverpostej', source: 'fcdb' });
    expect(c.per100g).toEqual({ kcal: 237.467, protein: 11.267, carbs: 4.7, fat: 19.2 });
  });

  it('replaces the row and keeps the old match as an alternative', () => {
    const row: ReviewRow = {
      key: 'k1',
      aiName: 'leverpostej',
      candidate: old,
      alternatives: [],
      amount: { grams: 30, unit: null, unitCount: null },
      needsReview: true,
    };
    const next = applyPick(row, picked);
    expect(next.candidate?.foodId).toBe(leverpostej.id);
    expect(next.alternatives.map((a) => a.foodId)).toEqual([old.foodId]);
    expect(next.amount).toEqual({ grams: 35, unit: 'skive', unitCount: 2 });
    expect(next.needsReview).toBe(false);
  });

  it('makes a new row for "Tilføj vare manuelt"', () => {
    const row = rowFromPick('manual-0', picked);
    expect(row).toMatchObject({ key: 'manual-0', aiName: 'Leverpostej', alternatives: [] });
    expect(row.candidate?.foodId).toBe(leverpostej.id);
  });
});
