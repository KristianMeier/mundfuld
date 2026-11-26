import { describe, expect, it } from 'vitest';
import { gramsFromUnit, nutritionForGrams, roundMacros, sumMacros } from './nutrition.js';

// Leverpostej, FCDB v6.1 FoodID 1010 (per 100 g, as in apps/api/test/fixtures/fcdb-sample.json).
const leverpostej = { kcal: 237.467, protein: 11.267, carbs: 4.7, fat: 19.2 };

describe('nutritionForGrams', () => {
  it('scales per-100 g values and rounds kcal to whole numbers, macros to 1 decimal', () => {
    expect(nutritionForGrams(leverpostej, 20)).toEqual({
      kcal: 47,
      protein: 2.3,
      carbs: 0.9,
      fat: 3.8,
    });
  });

  it('returns zero for zero grams', () => {
    expect(nutritionForGrams(leverpostej, 0)).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
  });

  it('treats missing values as 0', () => {
    expect(nutritionForGrams({ kcal: 100, protein: null, carbs: null, fat: 5 }, 50)).toEqual({
      kcal: 50,
      protein: 0,
      carbs: 0,
      fat: 2.5,
    });
  });
});

describe('sumMacros', () => {
  it('adds entries without floating point noise', () => {
    const total = sumMacros([
      { kcal: 47, protein: 0.1, carbs: 0.2, fat: 3.8 },
      { kcal: 89, protein: 0.2, carbs: 0.1, fat: 0.7 },
    ]);
    expect(total).toEqual({ kcal: 136, protein: 0.3, carbs: 0.3, fat: 4.5 });
  });

  it('is zero for an empty day', () => {
    expect(sumMacros([])).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
  });
});

describe('helpers', () => {
  it('gramsFromUnit: 2 slices of 45 g is 90 g', () => {
    expect(gramsFromUnit(2, 45)).toBe(90);
    expect(gramsFromUnit(1.5, 15)).toBe(22.5);
  });

  it('roundMacros', () => {
    expect(roundMacros({ kcal: 99.5, protein: 1.25, carbs: 0.04, fat: 2.06 })).toEqual({
      kcal: 100,
      protein: 1.3,
      carbs: 0,
      fat: 2.1,
    });
  });
});
