import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import {
  type DiaryEntry,
  type LogSavedMealInput,
  type NewSavedMealInput,
  SAVED_MEALS_MAX,
  type SavedMeal,
  hasCompleteNutrition,
  nutritionForGrams,
  sumMacros,
} from '@mundfuld/shared';
import { diaryEntries, foods, savedMealItems, savedMeals } from '../db/schema.js';
import { addEntries } from './diary.js';
import type { AppDb } from './food-search.js';

/** Saved-meal user errors; routes turn them into a 4xx with a Danish message. */
export class SavedMealError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    readonly code: 'NOT_FOUND' | 'EMPTY_MEAL' | 'TOO_MANY',
    message: string,
  ) {
    super(message);
  }
}

/** The user's saved meals, newest first, with totals computed from today's food data. */
export async function listSavedMeals(db: AppDb, userId: string): Promise<SavedMeal[]> {
  const meals = await db
    .select({ id: savedMeals.id, name: savedMeals.name, createdAt: savedMeals.createdAt })
    .from(savedMeals)
    .where(eq(savedMeals.userId, userId))
    .orderBy(desc(savedMeals.createdAt));
  if (meals.length === 0) return [];
  const items = await db
    .select({
      savedMealId: savedMealItems.savedMealId,
      foodId: savedMealItems.foodId,
      foodName: foods.nameDa,
      source: foods.source,
      grams: savedMealItems.grams,
      unit: savedMealItems.unit,
      unitCount: savedMealItems.unitCount,
      kcal: foods.kcal100g,
      protein: foods.protein100g,
      carbs: foods.carbs100g,
      fat: foods.fat100g,
    })
    .from(savedMealItems)
    .innerJoin(foods, eq(foods.id, savedMealItems.foodId))
    .where(
      inArray(
        savedMealItems.savedMealId,
        meals.map((m) => m.id),
      ),
    )
    .orderBy(asc(savedMealItems.position));

  return meals.map((m) => {
    const own = items.filter((i) => i.savedMealId === m.id);
    const macros = own
      .filter((i) => hasCompleteNutrition({ ...i, fiber: null, sugar: null, salt: null }))
      .map((i) =>
        nutritionForGrams(
          { kcal: i.kcal ?? 0, protein: i.protein ?? 0, carbs: i.carbs ?? 0, fat: i.fat ?? 0 },
          i.grams,
        ),
      );
    return {
      id: m.id,
      name: m.name,
      createdAt: m.createdAt.toISOString(),
      items: own.map((i) => ({
        foodId: i.foodId,
        foodName: i.foodName,
        source: i.source as SavedMeal['items'][number]['source'],
        grams: i.grams,
        unit: i.unit,
        unitCount: i.unitCount,
      })),
      totals: sumMacros(macros),
    };
  });
}

/**
 * "Gem som måltid": copies the foods and amounts of one diary meal on one date. Only the
 * user's own entries are read; nothing from the client except the name, date and meal.
 */
export async function createSavedMeal(
  db: AppDb,
  userId: string,
  input: NewSavedMealInput,
): Promise<SavedMeal> {
  const source = await db
    .select({
      foodId: diaryEntries.foodId,
      grams: diaryEntries.grams,
      unit: diaryEntries.unit,
      unitCount: diaryEntries.unitCount,
    })
    .from(diaryEntries)
    .where(
      and(
        eq(diaryEntries.userId, userId),
        eq(diaryEntries.date, input.date),
        eq(diaryEntries.meal, input.meal),
      ),
    )
    .orderBy(asc(diaryEntries.createdAt));
  if (source.length === 0) {
    throw new SavedMealError(400, 'EMPTY_MEAL', 'Måltidet er tomt – der er ikke noget at gemme.');
  }
  return insertSavedMeal(db, userId, input.name, source);
}

/**
 * Inserts a saved meal with its items (in this order), after the per-user limit check. Shared by
 * "Gem som måltid" and beta "recipes" (POST /api/recipes).
 */
export async function insertSavedMeal(
  db: AppDb,
  userId: string,
  name: string,
  source: { foodId: string; grams: number; unit: string | null; unitCount: number | null }[],
): Promise<SavedMeal> {
  const existing = await db
    .select({ id: savedMeals.id })
    .from(savedMeals)
    .where(eq(savedMeals.userId, userId));
  if (existing.length >= SAVED_MEALS_MAX) {
    throw new SavedMealError(
      409,
      'TOO_MANY',
      `Du kan højst have ${SAVED_MEALS_MAX} gemte måltider. Slet et, du ikke bruger.`,
    );
  }

  const [meal] = await db
    .insert(savedMeals)
    .values({ userId, name })
    .returning({ id: savedMeals.id });
  const id = (meal as { id: string }).id;
  try {
    await db.insert(savedMealItems).values(
      source.map((s, position) => ({
        savedMealId: id,
        foodId: s.foodId,
        grams: s.grams,
        unit: s.unit,
        unitCount: s.unitCount,
        position,
      })),
    );
  } catch (err) {
    // No interactive transactions on neon-http: undo the empty meal row by hand.
    await db.delete(savedMeals).where(eq(savedMeals.id, id));
    throw err;
  }
  const all = await listSavedMeals(db, userId);
  return all.find((m) => m.id === id) as SavedMeal;
}

export async function deleteSavedMeal(db: AppDb, userId: string, id: string): Promise<void> {
  const deleted = await db
    .delete(savedMeals)
    .where(and(eq(savedMeals.id, id), eq(savedMeals.userId, userId)))
    .returning({ id: savedMeals.id });
  if (deleted.length === 0) throw new SavedMealError(404, 'NOT_FOUND', 'Måltidet findes ikke.');
}

/**
 * Logs a saved meal with one tap. Goes through addEntries, so nutrition is computed from the
 * current food data on the server (logSource 'repeat').
 */
export async function logSavedMeal(
  db: AppDb,
  userId: string,
  id: string,
  input: LogSavedMealInput,
): Promise<DiaryEntry[]> {
  const [meal] = await db
    .select({ id: savedMeals.id })
    .from(savedMeals)
    .where(and(eq(savedMeals.id, id), eq(savedMeals.userId, userId)));
  if (!meal) throw new SavedMealError(404, 'NOT_FOUND', 'Måltidet findes ikke.');
  const items = await db
    .select({
      foodId: savedMealItems.foodId,
      grams: savedMealItems.grams,
      unit: savedMealItems.unit,
      unitCount: savedMealItems.unitCount,
    })
    .from(savedMealItems)
    .where(eq(savedMealItems.savedMealId, id))
    .orderBy(asc(savedMealItems.position));
  if (items.length === 0) throw new SavedMealError(400, 'EMPTY_MEAL', 'Måltidet er tomt.');
  return addEntries(db, userId, {
    date: input.date,
    meal: input.meal,
    items: items.map((i) => ({
      foodId: i.foodId,
      grams: i.grams,
      unit: i.unit,
      unitCount: i.unitCount,
      logSource: 'repeat' as const,
    })),
  });
}
