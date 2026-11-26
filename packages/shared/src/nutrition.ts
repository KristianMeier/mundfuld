/**
 * Goal calculations (SPEC.md F2). Pure functions, unit-tested in nutrition.test.ts.
 */

export type Sex = 'male' | 'female' | 'other';
export type Goal = 'lose' | 'maintain' | 'gain';

/** Activity factors offered in onboarding (SPEC.md F2, screen 2). */
export const ACTIVITY_FACTORS = [1.2, 1.375, 1.55, 1.725] as const;
export type ActivityFactor = (typeof ACTIVITY_FACTORS)[number];

/** Allowed weekly pace for lose/gain. Max 0.5 kg/week by design. */
export const PACES = [0.25, 0.5] as const;
export type Pace = (typeof PACES)[number];

/** kcal per kg body weight change (SPEC.md F2). */
export const KCAL_PER_KG = 7700;

/** Lowest kcal target we will ever suggest, before comparing with BMR. */
export const KCAL_FLOOR: Record<Sex, number> = {
  male: 1500,
  female: 1200,
  // Not specified in SPEC.md; we use the higher (safer) of the two.
  other: 1500,
};

export type GoalInput = {
  sex: Sex;
  birthYear: number;
  heightCm: number;
  weightKg: number;
  activityFactor: ActivityFactor;
  goal: Goal;
  /** Ignored when goal is 'maintain'. */
  paceKgPerWeek: Pace;
};

export type GoalResult = {
  age: number;
  bmr: number;
  tdee: number;
  kcalTarget: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** True when the safety floor raised the target (show a friendly note). */
  limitedBySafetyFloor: boolean;
};

export function ageFromBirthYear(birthYear: number, today = new Date()): number {
  return today.getFullYear() - birthYear;
}

/** Mifflin-St Jeor. 'other' = average of male and female. */
export function bmr(sex: Sex, weightKg: number, heightCm: number, age: number): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  const male = base + 5;
  const female = base - 161;
  if (sex === 'male') return male;
  if (sex === 'female') return female;
  return (male + female) / 2;
}

export function tdee(bmrKcal: number, activityFactor: number): number {
  return bmrKcal * activityFactor;
}

/** Daily kcal adjustment for a weekly pace: 0.5 kg/week = 550 kcal/day. */
export function dailyAdjustment(goal: Goal, paceKgPerWeek: number): number {
  if (goal === 'maintain') return 0;
  const delta = (paceKgPerWeek * KCAL_PER_KG) / 7;
  return goal === 'lose' ? -delta : delta;
}

/** Protein 1.6 g/kg, fat 30 % of kcal, carbs = the rest (never negative). Whole grams. */
export function macros(kcalTarget: number, weightKg: number) {
  const proteinG = Math.round(1.6 * weightKg);
  const fatG = Math.round((kcalTarget * 0.3) / 9);
  const carbsG = Math.max(0, Math.round((kcalTarget - proteinG * 4 - fatG * 9) / 4));
  return { proteinG, carbsG, fatG };
}

export function calculateGoals(input: GoalInput, today = new Date()): GoalResult {
  const age = ageFromBirthYear(input.birthYear, today);
  const bmrKcal = bmr(input.sex, input.weightKg, input.heightCm, age);
  const tdeeKcal = tdee(bmrKcal, input.activityFactor);
  const raw = tdeeKcal + dailyAdjustment(input.goal, input.paceKgPerWeek);
  const floor = Math.max(bmrKcal, KCAL_FLOOR[input.sex]);
  const limitedBySafetyFloor = raw < floor;
  const kcalTarget = Math.round(limitedBySafetyFloor ? floor : raw);

  return {
    age,
    bmr: Math.round(bmrKcal),
    tdee: Math.round(tdeeKcal),
    kcalTarget,
    ...macros(kcalTarget, input.weightKg),
    limitedBySafetyFloor,
  };
}
