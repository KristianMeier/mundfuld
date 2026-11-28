import * as z from 'zod/mini';
import { FoodSource, Per100g } from './foods.js';

export const Meal = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);
export type Meal = z.infer<typeof Meal>;
export const MEAL_ORDER: readonly Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export const LogSource = z.enum([
  'voice',
  'photo',
  'photo_voice',
  'text',
  'search',
  'barcode',
  'repeat',
]);
export type LogSource = z.infer<typeof LogSource>;

export const IsoDate = z.string().check(
  z.regex(/^\d{4}-\d{2}-\d{2}$/),
  z.refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), 'Ugyldig dato'),
);

/**
 * Default meal from the local clock (SPEC.md F3): before 10:30 breakfast, 10:30–14:30 lunch,
 * 17–21 dinner, otherwise snack.
 */
export function mealForTime(d: Date): Meal {
  const minutes = d.getHours() * 60 + d.getMinutes();
  if (minutes < 10 * 60 + 30) return 'breakfast';
  if (minutes < 14 * 60 + 30) return 'lunch';
  if (minutes >= 17 * 60 && minutes < 21 * 60) return 'dinner';
  return 'snack';
}

const MacrosSchema = z.object({
  kcal: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
});

const grams = z.number().check(z.gt(0), z.maximum(5000));
const unitCount = z.number().check(z.gt(0), z.maximum(100));

export const DiaryEntry = z.object({
  id: z.string(),
  date: z.string(),
  meal: Meal,
  foodId: z.string(),
  foodName: z.string(),
  source: FoodSource,
  grams: z.number(),
  unit: z.nullable(z.string()),
  unitCount: z.nullable(z.number()),
  logSource: LogSource,
  nutrition: MacrosSchema,
  /** FCDB food group of the food; null for OFF. Only used for wording (units.ts). */
  category: z.optional(z.nullable(z.string())),
});
export type DiaryEntry = z.infer<typeof DiaryEntry>;

export const MealDay = z.object({ entries: z.array(DiaryEntry), totals: MacrosSchema });
export type MealDay = z.infer<typeof MealDay>;

/** GET /api/diary?date= */
export const DiaryDay = z.object({
  date: z.string(),
  targets: z.object({ kcal: z.nullable(z.number()), protein: z.nullable(z.number()) }),
  totals: MacrosSchema,
  meals: z.object({
    breakfast: MealDay,
    lunch: MealDay,
    dinner: MealDay,
    snack: MealDay,
  }),
});
export type DiaryDay = z.infer<typeof DiaryDay>;

export const DiaryQuery = z.object({ date: IsoDate });

/** POST /api/diary/entries. Nutrition is always computed on the server from the food. */
export const NewEntriesInput = z.object({
  date: IsoDate,
  meal: Meal,
  /** Set when the entries come from an AI parse (review screen); must be the user's own. */
  aiRequestId: z.optional(z.string().check(z.uuid())),
  /** Beta "canteen": the saved place the entries were logged at; must be the user's own. */
  placeId: z.optional(z.string().check(z.uuid())),
  items: z
    .array(
      z.object({
        foodId: z.string().check(z.uuid()),
        grams,
        unit: z.optional(z.nullable(z.string().check(z.maxLength(20)))),
        unitCount: z.optional(z.nullable(unitCount)),
        logSource: LogSource,
        /** Beta "multiMeal": this item goes to another date than `date`. */
        date: z.optional(IsoDate),
        /** Beta "multiMeal": this item goes to another meal than `meal`. */
        meal: z.optional(Meal),
      }),
    )
    .check(z.minLength(1), z.maxLength(30)),
});
export type NewEntriesInput = z.infer<typeof NewEntriesInput>;

/** PATCH /api/diary/entries/:id */
export const PatchEntryInput = z.object({
  grams: z.optional(grams),
  unit: z.optional(z.nullable(z.string().check(z.maxLength(20)))),
  unitCount: z.optional(z.nullable(unitCount)),
  meal: z.optional(Meal),
});
export type PatchEntryInput = z.infer<typeof PatchEntryInput>;

/** POST /api/diary/copy: copy one meal from a date to another date (F8 "gentag"). */
export const CopyMealInput = z.object({
  fromDate: IsoDate,
  toDate: IsoDate,
  meal: Meal,
});
export type CopyMealInput = z.infer<typeof CopyMealInput>;

export const EntriesResponse = z.object({ entries: z.array(DiaryEntry) });
export type EntriesResponse = z.infer<typeof EntriesResponse>;

export const PortionUnit = z.object({ unit: z.string(), grams: z.number() });
export type PortionUnit = z.infer<typeof PortionUnit>;

/** GET /api/foods/:id */
export const FoodDetail = z.object({
  id: z.string(),
  name: z.string(),
  source: FoodSource,
  brand: z.nullable(z.string()),
  category: z.nullable(z.string()),
  per100g: Per100g,
  portionUnits: z.array(PortionUnit),
  isFavorite: z.boolean(),
});
export type FoodDetail = z.infer<typeof FoodDetail>;
