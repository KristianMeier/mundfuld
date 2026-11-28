import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import {
  type CopyMealInput,
  type DiaryDay,
  type DiaryEntry,
  type FoodDetail,
  type FoodSummary,
  MEAL_ORDER,
  type Meal,
  type NewEntriesInput,
  type PatchEntryInput,
  type PortionUnit,
  hasCompleteNutrition,
  nutritionForGrams,
  sumMacros,
} from '@mundfuld/shared';
import { aiRequests, diaryEntries, favorites, foods, portionUnits } from '../db/schema.js';
import { loadProfile } from '../routes/profile.js';
import type { AppDb } from './food-search.js';
import { touchPlace } from './places.js';

/** Thrown for user errors; routes turn it into a 4xx with a Danish message. */
export class DiaryError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    readonly code: 'NOT_FOUND' | 'INCOMPLETE_NUTRITION' | 'VALIDATION_FAILED' | 'ALREADY_SAVED',
    message: string,
  ) {
    super(message);
  }
}

const entryColumns = {
  id: diaryEntries.id,
  date: diaryEntries.date,
  meal: diaryEntries.meal,
  foodId: diaryEntries.foodId,
  foodName: foods.nameDa,
  source: foods.source,
  category: foods.category,
  grams: diaryEntries.grams,
  unit: diaryEntries.unit,
  unitCount: diaryEntries.unitCount,
  logSource: diaryEntries.logSource,
  kcal: diaryEntries.kcal,
  protein: diaryEntries.proteinG,
  carbs: diaryEntries.carbsG,
  fat: diaryEntries.fatG,
};

type EntryRow = {
  id: string;
  date: string;
  meal: string;
  foodId: string;
  foodName: string;
  source: string;
  category: string | null;
  grams: number;
  unit: string | null;
  unitCount: number | null;
  logSource: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
};

function toEntry(r: EntryRow): DiaryEntry {
  return {
    id: r.id,
    date: r.date,
    meal: r.meal as Meal,
    foodId: r.foodId,
    foodName: r.foodName,
    source: r.source as DiaryEntry['source'],
    grams: r.grams,
    unit: r.unit,
    unitCount: r.unitCount,
    logSource: r.logSource as DiaryEntry['logSource'],
    nutrition: { kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat },
    category: r.category,
  };
}

async function entriesWhere(db: AppDb, where: ReturnType<typeof and>): Promise<DiaryEntry[]> {
  const rows = await db
    .select(entryColumns)
    .from(diaryEntries)
    .innerJoin(foods, eq(foods.id, diaryEntries.foodId))
    .where(where)
    .orderBy(diaryEntries.createdAt);
  return rows.map(toEntry);
}

export async function getDay(db: AppDb, userId: string, date: string): Promise<DiaryDay> {
  const [entries, profile] = await Promise.all([
    entriesWhere(db, and(eq(diaryEntries.userId, userId), eq(diaryEntries.date, date))),
    loadProfile(db, userId),
  ]);
  const meals = Object.fromEntries(
    MEAL_ORDER.map((meal) => {
      const list = entries.filter((e) => e.meal === meal);
      return [meal, { entries: list, totals: sumMacros(list.map((e) => e.nutrition)) }];
    }),
  ) as DiaryDay['meals'];
  return {
    date,
    targets: { kcal: profile?.kcalTarget ?? null, protein: profile?.proteinGTarget ?? null },
    totals: sumMacros(entries.map((e) => e.nutrition)),
    meals,
  };
}

type FoodNutritionRow = {
  id: string;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
};

async function loadFoodsForNutrition(
  db: AppDb,
  ids: string[],
): Promise<Map<string, FoodNutritionRow>> {
  const rows = await db
    .select({
      id: foods.id,
      kcal: foods.kcal100g,
      protein: foods.protein100g,
      carbs: foods.carbs100g,
      fat: foods.fat100g,
    })
    .from(foods)
    .where(inArray(foods.id, ids));
  return new Map(rows.map((r) => [r.id, r]));
}

function requireComplete(food: FoodNutritionRow | undefined): FoodNutritionRow {
  if (!food) throw new DiaryError(404, 'NOT_FOUND', 'Varen findes ikke.');
  if (!hasCompleteNutrition({ ...food, fiber: null, sugar: null, salt: null })) {
    throw new DiaryError(
      400,
      'INCOMPLETE_NUTRITION',
      'Varen har ufuldstændige næringsdata. Vælg en anden vare.',
    );
  }
  return food;
}

/** Saves one or more entries. Nutrition comes from the food in the database, never the client. */
export async function addEntries(
  db: AppDb,
  userId: string,
  input: NewEntriesInput,
): Promise<DiaryEntry[]> {
  if (input.aiRequestId) {
    const [own] = await db
      .select({ id: aiRequests.id })
      .from(aiRequests)
      .where(and(eq(aiRequests.id, input.aiRequestId), eq(aiRequests.userId, userId)));
    if (!own) throw new DiaryError(404, 'NOT_FOUND', 'AI-forespørgslen findes ikke.');
    // A double tap on "Gem i dagbogen" (or a retry after a lost response) must not log twice.
    const [saved] = await db
      .select({ id: diaryEntries.id })
      .from(diaryEntries)
      .where(and(eq(diaryEntries.aiRequestId, input.aiRequestId), eq(diaryEntries.userId, userId)))
      .limit(1);
    if (saved) throw new DiaryError(409, 'ALREADY_SAVED', 'Det her måltid er allerede gemt.');
  }
  // Beta "canteen": the place must be the user's own; saving with it marks it as used now.
  if (input.placeId && !(await touchPlace(db, userId, input.placeId))) {
    throw new DiaryError(404, 'NOT_FOUND', 'Stedet findes ikke.');
  }
  const foodsById = await loadFoodsForNutrition(db, [...new Set(input.items.map((i) => i.foodId))]);
  // One insert gives every row the same now(); spread created_at by 1 ms so the diary (ordered by
  // created_at) keeps the order the items were sent in.
  const base = Date.now();
  const values = input.items.map((item, idx) => {
    const n = nutritionForGrams(requireComplete(foodsById.get(item.foodId)), item.grams);
    return {
      userId,
      date: item.date ?? input.date,
      meal: item.meal ?? input.meal,
      foodId: item.foodId,
      grams: item.grams,
      unit: item.unit ?? null,
      unitCount: item.unitCount ?? null,
      kcal: n.kcal,
      proteinG: n.protein,
      carbsG: n.carbs,
      fatG: n.fat,
      logSource: item.logSource,
      aiRequestId: input.aiRequestId ?? null,
      placeId: input.placeId ?? null,
      createdAt: new Date(base + idx),
    };
  });
  const inserted = await db.insert(diaryEntries).values(values).returning({ id: diaryEntries.id });
  return entriesWhere(
    db,
    and(
      eq(diaryEntries.userId, userId),
      inArray(
        diaryEntries.id,
        inserted.map((r) => r.id),
      ),
    ),
  );
}

export async function patchEntry(
  db: AppDb,
  userId: string,
  id: string,
  patch: PatchEntryInput,
): Promise<DiaryEntry> {
  const [existing] = await db
    .select({ foodId: diaryEntries.foodId })
    .from(diaryEntries)
    .where(and(eq(diaryEntries.id, id), eq(diaryEntries.userId, userId)));
  if (!existing) throw new DiaryError(404, 'NOT_FOUND', 'Indgangen findes ikke.');

  const set: Partial<typeof diaryEntries.$inferInsert> = {};
  if (patch.meal) set.meal = patch.meal;
  if (patch.unit !== undefined) set.unit = patch.unit;
  if (patch.unitCount !== undefined) set.unitCount = patch.unitCount;
  if (patch.grams !== undefined) {
    const food = requireComplete(
      (await loadFoodsForNutrition(db, [existing.foodId])).get(existing.foodId),
    );
    const n = nutritionForGrams(food, patch.grams);
    Object.assign(set, {
      grams: patch.grams,
      kcal: n.kcal,
      proteinG: n.protein,
      carbsG: n.carbs,
      fatG: n.fat,
    });
  }
  if (Object.keys(set).length > 0) {
    await db
      .update(diaryEntries)
      .set(set)
      .where(and(eq(diaryEntries.id, id), eq(diaryEntries.userId, userId)));
  }
  const [entry] = await entriesWhere(
    db,
    and(eq(diaryEntries.id, id), eq(diaryEntries.userId, userId)),
  );
  return entry as DiaryEntry;
}

export async function deleteEntry(db: AppDb, userId: string, id: string): Promise<void> {
  const deleted = await db
    .delete(diaryEntries)
    .where(and(eq(diaryEntries.id, id), eq(diaryEntries.userId, userId)))
    .returning({ id: diaryEntries.id });
  if (deleted.length === 0) throw new DiaryError(404, 'NOT_FOUND', 'Indgangen findes ikke.');
}

/** Copies a meal from one date to another, keeping the saved nutrition snapshot. */
export async function copyMeal(
  db: AppDb,
  userId: string,
  input: CopyMealInput,
): Promise<DiaryEntry[]> {
  const source = await db
    .select()
    .from(diaryEntries)
    .where(
      and(
        eq(diaryEntries.userId, userId),
        eq(diaryEntries.date, input.fromDate),
        eq(diaryEntries.meal, input.meal),
      ),
    )
    .orderBy(diaryEntries.createdAt);
  if (source.length === 0) return [];
  const base = Date.now();
  const inserted = await db
    .insert(diaryEntries)
    .values(
      source.map((e, idx) => ({
        userId,
        date: input.toDate,
        meal: input.meal,
        foodId: e.foodId,
        grams: e.grams,
        unit: e.unit,
        unitCount: e.unitCount,
        kcal: e.kcal,
        proteinG: e.proteinG,
        carbsG: e.carbsG,
        fatG: e.fatG,
        logSource: 'repeat',
        createdAt: new Date(base + idx),
      })),
    )
    .returning({ id: diaryEntries.id });
  return entriesWhere(
    db,
    and(
      eq(diaryEntries.userId, userId),
      inArray(
        diaryEntries.id,
        inserted.map((r) => r.id),
      ),
    ),
  );
}

// ---------------------------------------------------------------------------
// Foods: details, recent and favourites (F8)
// ---------------------------------------------------------------------------

export const summaryColumns = {
  id: foods.id,
  name: foods.nameDa,
  source: foods.source,
  brand: foods.brand,
  category: foods.category,
  kcal: foods.kcal100g,
  protein: foods.protein100g,
  carbs: foods.carbs100g,
  fat: foods.fat100g,
  fiber: foods.fiber100g,
  sugar: foods.sugar100g,
  salt: foods.salt100g,
};

type SummaryRow = {
  id: string;
  name: string;
  source: string;
  brand: string | null;
  category: string | null;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
  sugar: number | null;
  salt: number | null;
};

export function toSummary(r: SummaryRow): FoodSummary {
  return {
    id: r.id,
    name: r.name,
    source: r.source as FoodSummary['source'],
    brand: r.brand,
    category: r.category,
    per100g: {
      kcal: r.kcal,
      protein: r.protein,
      carbs: r.carbs,
      fat: r.fat,
      fiber: r.fiber,
      sugar: r.sugar,
      salt: r.salt,
    },
    score: 1,
  };
}

/**
 * The 20 most recently logged unique foods. Beta "canteen": with `placeId`, the foods logged at
 * that place come first (most recent there first); `fromPlace` says how many they are.
 */
export async function recentFoods(
  db: AppDb,
  userId: string,
  opts: { placeId?: string; limit?: number } = {},
): Promise<{ items: FoodSummary[]; fromPlace: number }> {
  const placeId = opts.placeId ?? null;
  const recent = db
    .select({
      foodId: diaryEntries.foodId,
      lastUsed: sql<Date>`max(${diaryEntries.createdAt})`.as('last_used'),
      // NULL for every food without a place (the plain list).
      placeUsed:
        sql<Date | null>`max(${diaryEntries.createdAt}) filter (where ${diaryEntries.placeId} = ${placeId}::uuid)`.as(
          'place_used',
        ),
    })
    .from(diaryEntries)
    .where(eq(diaryEntries.userId, userId))
    .groupBy(diaryEntries.foodId)
    .as('recent');
  const rows = await db
    .select({ ...summaryColumns, placeUsed: recent.placeUsed })
    .from(recent)
    .innerJoin(foods, eq(foods.id, recent.foodId))
    .orderBy(sql`${recent.placeUsed} desc nulls last`, desc(recent.lastUsed))
    .limit(opts.limit ?? 20);
  return {
    items: rows.map(({ placeUsed: _p, ...r }) => toSummary(r)),
    fromPlace: rows.filter((r) => r.placeUsed !== null).length,
  };
}

export async function listFavorites(db: AppDb, userId: string): Promise<FoodSummary[]> {
  const rows = await db
    .select(summaryColumns)
    .from(favorites)
    .innerJoin(foods, eq(foods.id, favorites.foodId))
    .where(eq(favorites.userId, userId))
    .orderBy(foods.nameDa);
  return rows.map(toSummary);
}

export async function addFavorite(db: AppDb, userId: string, foodId: string): Promise<void> {
  const [food] = await db.select({ id: foods.id }).from(foods).where(eq(foods.id, foodId));
  if (!food) throw new DiaryError(404, 'NOT_FOUND', 'Varen findes ikke.');
  await db.insert(favorites).values({ userId, foodId }).onConflictDoNothing();
}

export async function removeFavorite(db: AppDb, userId: string, foodId: string): Promise<void> {
  await db.delete(favorites).where(and(eq(favorites.userId, userId), eq(favorites.foodId, foodId)));
}

/** Food with its household units: food-specific units win over generic ones. */
export async function foodDetail(db: AppDb, userId: string, foodId: string): Promise<FoodDetail> {
  const [row] = await db.select(summaryColumns).from(foods).where(eq(foods.id, foodId));
  if (!row) throw new DiaryError(404, 'NOT_FOUND', 'Varen findes ikke.');
  const units = await portionUnitsFor(db, foodId);
  const [fav] = await db
    .select({ foodId: favorites.foodId })
    .from(favorites)
    .where(and(eq(favorites.userId, userId), eq(favorites.foodId, foodId)));
  const s = toSummary(row);
  return {
    id: s.id,
    name: s.name,
    source: s.source,
    brand: s.brand,
    category: s.category,
    per100g: s.per100g,
    portionUnits: units,
    isFavorite: !!fav,
  };
}

/** Household units for a food: food-specific units win over generic ones (SPEC.md 9.4). */
export async function portionUnitsFor(db: AppDb, foodId: string): Promise<PortionUnit[]> {
  return (await portionUnitsWithSource(db, foodId)).map(({ unit, grams }) => ({ unit, grams }));
}

/** A portion unit and whether it is a generic row (food_id null) rather than food-specific. */
export type SourcedPortionUnit = PortionUnit & { generic: boolean };

/** Like portionUnitsFor, but keeps where each unit came from. foodId null → generic units only. */
export async function portionUnitsWithSource(
  db: AppDb,
  foodId: string | null,
): Promise<SourcedPortionUnit[]> {
  const units = await db
    .select({ unit: portionUnits.unit, grams: portionUnits.grams, foodId: portionUnits.foodId })
    .from(portionUnits)
    .where(
      foodId
        ? or(eq(portionUnits.foodId, foodId), isNull(portionUnits.foodId))
        : isNull(portionUnits.foodId),
    );
  const byUnit = new Map<string, SourcedPortionUnit>();
  for (const u of units.filter((x) => x.foodId !== null)) {
    byUnit.set(u.unit, { unit: u.unit, grams: u.grams, generic: false });
  }
  for (const u of units.filter((x) => x.foodId === null)) {
    if (!byUnit.has(u.unit)) byUnit.set(u.unit, { unit: u.unit, grams: u.grams, generic: true });
  }
  return [...byUnit.values()];
}
