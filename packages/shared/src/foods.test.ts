import { describe, expect, it } from 'vitest';
import { FoodSearchQuery, hasCompleteNutrition } from './index.js';

describe('FoodSearchQuery', () => {
  it('trims q and defaults limit to 20', () => {
    expect(FoodSearchQuery.parse({ q: '  leverpostej ' })).toEqual({ q: 'leverpostej', limit: 20 });
  });

  it('coerces limit from the query string', () => {
    expect(FoodSearchQuery.parse({ q: 'ost', limit: '5' }).limit).toBe(5);
  });

  it('rejects empty, too long and out-of-range input', () => {
    expect(FoodSearchQuery.safeParse({ q: '   ' }).success).toBe(false);
    expect(FoodSearchQuery.safeParse({ q: 'x'.repeat(101) }).success).toBe(false);
    expect(FoodSearchQuery.safeParse({ q: 'ost', limit: '0' }).success).toBe(false);
    expect(FoodSearchQuery.safeParse({ q: 'ost', limit: '51' }).success).toBe(false);
  });
});

describe('hasCompleteNutrition', () => {
  const full = { kcal: 1, protein: 1, carbs: 1, fat: 1, fiber: null, sugar: null, salt: null };

  it('needs kcal, protein, carbs and fat; fibre, sugar and salt are optional', () => {
    expect(hasCompleteNutrition(full)).toBe(true);
    expect(hasCompleteNutrition({ ...full, protein: null })).toBe(false);
  });
});
