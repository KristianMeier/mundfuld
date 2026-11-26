import { describe, expect, it } from 'vitest';
import { GoalsInput } from './profile.js';

describe('GoalsInput', () => {
  it('accepts no targets at all', () => {
    expect(GoalsInput.parse({ kcalTarget: null, proteinGTarget: null })).toEqual({
      kcalTarget: null,
      proteinGTarget: null,
    });
  });

  it('accepts targets in range', () => {
    expect(GoalsInput.safeParse({ kcalTarget: 2000, proteinGTarget: 150 }).success).toBe(true);
    expect(GoalsInput.safeParse({ kcalTarget: 1200, proteinGTarget: null }).success).toBe(true);
  });

  it('never accepts a kcal target below 1200', () => {
    expect(GoalsInput.safeParse({ kcalTarget: 1199, proteinGTarget: null }).success).toBe(false);
    expect(GoalsInput.safeParse({ kcalTarget: 800, proteinGTarget: null }).success).toBe(false);
  });

  it('rejects absurd or fractional values', () => {
    expect(GoalsInput.safeParse({ kcalTarget: 9000, proteinGTarget: null }).success).toBe(false);
    expect(GoalsInput.safeParse({ kcalTarget: 2000.5, proteinGTarget: null }).success).toBe(false);
    expect(GoalsInput.safeParse({ kcalTarget: null, proteinGTarget: 5 }).success).toBe(false);
  });
});
