import { describe, expect, it } from 'vitest';
import {
  type GoalInput,
  ageFromBirthYear,
  bmr,
  calculateGoals,
  dailyAdjustment,
  macros,
  tdee,
} from './nutrition.js';

const TODAY = new Date('2026-11-26T12:00:00Z');

describe('bmr (Mifflin-St Jeor)', () => {
  // 80 kg, 180 cm, 30 years: 10*80 + 6.25*180 - 5*30 = 1775
  it('adds 5 for men', () => expect(bmr('male', 80, 180, 30)).toBe(1780));
  it('subtracts 161 for women', () => expect(bmr('female', 80, 180, 30)).toBe(1614));
  it('uses the average for other', () => expect(bmr('other', 80, 180, 30)).toBe(1697));
});

describe('helpers', () => {
  it('age is calendar year minus birth year', () => {
    expect(ageFromBirthYear(1996, TODAY)).toBe(30);
  });

  it('tdee multiplies by the activity factor', () => {
    expect(tdee(1780, 1.55)).toBeCloseTo(2759);
  });

  it('0.5 kg/week is 550 kcal/day; maintain is 0', () => {
    expect(dailyAdjustment('lose', 0.5)).toBe(-550);
    expect(dailyAdjustment('gain', 0.25)).toBe(275);
    expect(dailyAdjustment('maintain', 0.5)).toBe(0);
  });

  it('macros: 1.6 g/kg protein, 30 % fat, carbs the rest', () => {
    // 2000 kcal, 75 kg: protein 120 g (480 kcal), fat 67 g (603 kcal), carbs (2000-480-603)/4 = 229
    expect(macros(2000, 75)).toEqual({ proteinG: 120, fatG: 67, carbsG: 229 });
  });

  it('carbs never go negative', () => {
    expect(macros(1200, 200).carbsG).toBe(0);
  });
});

describe('calculateGoals', () => {
  const mads: GoalInput = {
    sex: 'male',
    birthYear: 1992,
    heightCm: 182,
    weightKg: 85,
    activityFactor: 1.55,
    goal: 'maintain',
    paceKgPerWeek: 0.5,
  };

  it('maintain = TDEE', () => {
    // age 34: 850 + 1137.5 - 170 + 5 = 1822.5; * 1.55 = 2824.875
    const r = calculateGoals(mads, TODAY);
    expect(r).toMatchObject({ age: 34, bmr: 1823, tdee: 2825, kcalTarget: 2825 });
    expect(r.limitedBySafetyFloor).toBe(false);
    expect(r.proteinG).toBe(136);
  });

  it('lose 0.5 kg/week subtracts 550 kcal', () => {
    expect(calculateGoals({ ...mads, goal: 'lose' }, TODAY).kcalTarget).toBe(2275);
  });

  it('gain 0.25 kg/week adds 275 kcal', () => {
    expect(calculateGoals({ ...mads, goal: 'gain', paceKgPerWeek: 0.25 }, TODAY).kcalTarget).toBe(
      3100,
    );
  });

  it('never goes below max(BMR, 1200) for women', () => {
    // 50 kg, 155 cm, 60 years, sedentary: BMR 500 + 968.75 - 300 - 161 = 1007.75 -> floor 1200
    const r = calculateGoals(
      {
        sex: 'female',
        birthYear: 1966,
        heightCm: 155,
        weightKg: 50,
        activityFactor: 1.2,
        goal: 'lose',
        paceKgPerWeek: 0.5,
      },
      TODAY,
    );
    expect(r.kcalTarget).toBe(1200);
    expect(r.limitedBySafetyFloor).toBe(true);
  });

  it('never goes below BMR when BMR is above the fixed floor', () => {
    // Sedentary man losing fast: BMR 1823, TDEE 2187, raw 1637 -> BMR wins
    const r = calculateGoals({ ...mads, activityFactor: 1.2, goal: 'lose' }, TODAY);
    expect(r.kcalTarget).toBe(1823);
    expect(r.limitedBySafetyFloor).toBe(true);
  });

  it('uses the 1500 floor for men and for other', () => {
    const small: GoalInput = {
      sex: 'male',
      birthYear: 1946,
      heightCm: 160,
      weightKg: 55,
      activityFactor: 1.2,
      goal: 'lose',
      paceKgPerWeek: 0.5,
    };
    expect(calculateGoals(small, TODAY).kcalTarget).toBe(1500);
    expect(calculateGoals({ ...small, sex: 'other' }, TODAY).kcalTarget).toBe(1500);
  });
});
