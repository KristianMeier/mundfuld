import { describe, expect, it } from 'vitest';
import { IsoDate, NewEntriesInput, mealForTime } from './diary.js';

const at = (hh: number, mm: number) => new Date(2026, 10, 26, hh, mm);

describe('mealForTime', () => {
  it.each([
    [6, 0, 'breakfast'],
    [10, 29, 'breakfast'],
    [10, 30, 'lunch'],
    [14, 29, 'lunch'],
    [14, 30, 'snack'],
    [16, 59, 'snack'],
    [17, 0, 'dinner'],
    [20, 59, 'dinner'],
    [21, 0, 'snack'],
    [23, 30, 'snack'],
  ] as const)('%i:%i -> %s', (h, m, meal) => {
    expect(mealForTime(at(h, m))).toBe(meal);
  });
});

describe('IsoDate', () => {
  it('accepts real dates only', () => {
    expect(IsoDate.safeParse('2026-11-26').success).toBe(true);
    expect(IsoDate.safeParse('2026-13-01').success).toBe(false);
    expect(IsoDate.safeParse('26-11-2026').success).toBe(false);
  });
});

describe('NewEntriesInput', () => {
  const item = {
    foodId: '0b8c5e2e-3c1a-4d5e-9f00-1234567890ab',
    grams: 90,
    unit: 'skive',
    unitCount: 2,
    logSource: 'search',
  };

  it('accepts a valid entry', () => {
    expect(
      NewEntriesInput.safeParse({ date: '2026-11-26', meal: 'lunch', items: [item] }).success,
    ).toBe(true);
  });

  it('rejects zero grams, too many items and an empty list', () => {
    const bad = (items: unknown[]) =>
      NewEntriesInput.safeParse({ date: '2026-11-26', meal: 'lunch', items }).success;
    expect(bad([{ ...item, grams: 0 }])).toBe(false);
    expect(bad([])).toBe(false);
    expect(bad(Array.from({ length: 31 }, () => item))).toBe(false);
  });
});
