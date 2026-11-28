import { and, eq, inArray } from 'drizzle-orm';
import {
  type FoodSummary,
  type ProteinSuggestion,
  type ProteinSuggestions,
  hasCompleteNutrition,
  kcalBudget,
  nutritionForGrams,
  round1,
} from '@mundfuld/shared';
import { foods, portionUnits } from '../db/schema.js';
import { listActivities } from './activities.js';
import { userBetaFeatures } from './beta.js';
import { getDay, listFavorites, summaryColumns, toSummary } from './diary.js';
import type { AppDb } from './food-search.js';

/**
 * Beta "whatsMissing" (TODO 8.10). Everyday high-protein foods from FCDB, by FoodID, with a
 * typical portion. The list only SELECTS foods; every number shown comes from the foods table.
 * Portions are ordinary Danish servings (like the standard amounts in the parse prompt), not
 * nutrition values. Change the list freely; missing FoodIDs are skipped.
 */
export const PROTEIN_FOODS: readonly { foodId: string; grams: number }[] = [
  { foodId: '1693', grams: 200 }, // Skyr, 0.2 % fedt
  { foodId: '1679', grams: 100 }, // Hytteost, 5+
  { foodId: '307', grams: 150 }, // Kvark, 5+
  { foodId: '825', grams: 100 }, // Tun i vand, konserves
  { foodId: '754', grams: 50 }, // Kylling, bryst (filet), kogt, pålæg
  { foodId: '729', grams: 50 }, // Kalkun, bryst (filet), kogt/røget, pålæg
  { foodId: '1654', grams: 100 }, // Reje, dybvands, kogt, i lage
  { foodId: '562', grams: 150 }, // Torsk, filet, kogt
  { foodId: '828', grams: 50 }, // Roastbeef, pålæg
  { foodId: '750', grams: 50 }, // Hamburgerryg, kogt
  { foodId: '1664', grams: 60 }, // Æg, høne, skrabehøns, rå (1 æg)
  { foodId: '1806', grams: 100 }, // Edamamebønner (Sojabønner), pillede, frosne
  { foodId: '1807', grams: 150 }, // Linser, grønne, kogte, konserves
];

/** How many FCDB suggestions and favourites at most. */
export const MAX_SUGGESTIONS = 3;
export const MAX_FAVORITES = 2;
/**
 * A favourite counts as "much protein per kcal" from 0.1 g protein per kcal (40 % of the
 * energy from protein). A product choice, not a dietary threshold.
 */
export const MIN_PROTEIN_PER_KCAL = 0.1;
/** A portion may be shrunk to fit the kcal left, but not below half of it. */
const MIN_PORTION_SHARE = 0.5;
/** Favourites without a "portion" unit are suggested as 100 g. */
const DEFAULT_FAVORITE_GRAMS = 100;

const proteinPerKcal = (f: FoodSummary) => {
  const kcal = f.per100g.kcal ?? 0;
  return kcal > 0 ? (f.per100g.protein ?? 0) / kcal : 0;
};

/**
 * One suggestion: the usual portion, shrunk (to whole 5 g) to fit the kcal left – or null when
 * even half a portion doesn't fit. Never bigger than the usual portion.
 */
export function fitPortion(
  food: FoodSummary,
  portionGrams: number,
  kcalLeft: number | null,
  favorite: boolean,
): ProteinSuggestion | null {
  const per100g = {
    kcal: food.per100g.kcal ?? 0,
    protein: food.per100g.protein ?? 0,
    carbs: food.per100g.carbs ?? 0,
    fat: food.per100g.fat ?? 0,
  };
  let grams = portionGrams;
  if (kcalLeft !== null && per100g.kcal > 0) {
    const maxGrams = (kcalLeft / per100g.kcal) * 100;
    if (maxGrams < grams) grams = Math.floor(maxGrams / 5) * 5;
  }
  if (grams < portionGrams * MIN_PORTION_SHARE || grams <= 0) return null;
  const n = nutritionForGrams(per100g, grams);
  return { food, grams, kcal: n.kcal, protein: n.protein, favorite };
}

async function curatedFoods(db: AppDb): Promise<{ food: FoodSummary; grams: number }[]> {
  const ids = PROTEIN_FOODS.map((p) => p.foodId);
  const rows = await db
    .select({ ...summaryColumns, sourceId: foods.sourceId })
    .from(foods)
    .where(and(eq(foods.source, 'fcdb'), inArray(foods.sourceId, ids)));
  const byFoodId = new Map(rows.map((r) => [r.sourceId, toSummary(r)]));
  return PROTEIN_FOODS.flatMap((p) => {
    const food = byFoodId.get(p.foodId);
    return food && hasCompleteNutrition(food.per100g) ? [{ food, grams: p.grams }] : [];
  });
}

async function portionGrams(db: AppDb, ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select({ foodId: portionUnits.foodId, grams: portionUnits.grams })
    .from(portionUnits)
    .where(and(inArray(portionUnits.foodId, ids), eq(portionUnits.unit, 'portion')));
  return new Map(rows.flatMap((r) => (r.foodId ? [[r.foodId, r.grams] as const] : [])));
}

const byProteinPerKcal = (a: ProteinSuggestion, b: ProteinSuggestion) =>
  proteinPerKcal(b.food) - proteinPerKcal(a.food) || b.protein - a.protein;

export async function proteinSuggestions(
  db: AppDb,
  userId: string,
  date: string,
): Promise<ProteinSuggestions> {
  const [day, features] = await Promise.all([
    getDay(db, userId, date),
    userBetaFeatures(db, userId),
  ]);
  const burned = features.includes('garmin')
    ? (await listActivities(db, userId, date)).burnedKcal
    : 0;
  const budget = kcalBudget(day.targets.kcal, burned);
  const kcalLeft = budget === null ? null : round1(budget - day.totals.kcal);
  const proteinTarget = day.targets.protein;
  const proteinLeft = proteinTarget === null ? null : round1(proteinTarget - day.totals.protein);
  const base = { date, proteinLeft, kcalLeft, suggestions: [] };
  if (proteinLeft === null) return { ...base, status: 'no_target' };
  if (proteinLeft <= 0) return { ...base, status: 'reached' };
  // Never a nudge to eat less: no kcal left → no suggestions, just a neutral message.
  if (kcalLeft !== null && kcalLeft <= 0) return { ...base, status: 'no_room' };

  const favorites = (await listFavorites(db, userId)).filter(
    (f) => hasCompleteNutrition(f.per100g) && proteinPerKcal(f) >= MIN_PROTEIN_PER_KCAL,
  );
  const favGrams = await portionGrams(
    db,
    favorites.map((f) => f.id),
  );
  const favSuggestions = favorites
    .flatMap((f) => {
      const s = fitPortion(f, favGrams.get(f.id) ?? DEFAULT_FAVORITE_GRAMS, kcalLeft, true);
      return s ? [s] : [];
    })
    .sort(byProteinPerKcal)
    .slice(0, MAX_FAVORITES);
  const taken = new Set(favSuggestions.map((s) => s.food.id));
  const fcdb = (await curatedFoods(db))
    .filter((c) => !taken.has(c.food.id))
    .flatMap((c) => {
      const s = fitPortion(c.food, c.grams, kcalLeft, false);
      return s ? [s] : [];
    })
    .sort(byProteinPerKcal)
    .slice(0, MAX_SUGGESTIONS);
  const suggestions = [...favSuggestions, ...fcdb];
  return { ...base, status: suggestions.length ? 'suggestions' : 'none', suggestions };
}
