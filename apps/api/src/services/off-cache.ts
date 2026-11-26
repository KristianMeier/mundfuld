import { and, eq, gt, inArray } from 'drizzle-orm';
import { type BarcodeProduct, type FoodSummary, hasCompleteNutrition } from '@mundfuld/shared';
import { foods, portionUnits } from '../db/schema.js';
import { foodDetail, summaryColumns, toSummary } from './diary.js';
import type { AppDb } from './food-search.js';
import { type OffClient, OffError, type OffProduct } from './off.js';

/**
 * Open Food Facts cache in `foods` (source 'off', source_id = barcode, fetched_at).
 * Always the cache first; OFF only when the product is missing or older than 30 days.
 * A stale row is still served when OFF is busy, down or no longer knows the product.
 */
export const OFF_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** "Not found" answers are remembered per instance for a while, so rescans don't spend quota. */
const NOT_FOUND_TTL_MS = 10 * 60 * 1000;
const notFound = new Map<string, number>();

/** Test hook: forget remembered "not found" answers. */
export function clearOffNotFoundMemory(): void {
  notFound.clear();
}

/** Units we add per OFF product (food-specific rows in portion_units). */
export const OFF_UNIT_SERVING = 'portion';
export const OFF_UNIT_PACKAGE = 'pakke';

type OffExtra = { quantity: string | null; countries: string | null };

/** Insert or update one OFF product and its units; returns our food id. */
export async function upsertOffFood(db: AppDb, p: OffProduct, now: Date): Promise<string> {
  const values = {
    source: 'off',
    sourceId: p.code,
    nameDa: p.name,
    nameEn: null,
    brand: p.brand,
    category: null,
    kcal100g: p.per100g.kcal,
    protein100g: p.per100g.protein,
    carbs100g: p.per100g.carbs,
    fat100g: p.per100g.fat,
    fiber100g: p.per100g.fiber,
    sugar100g: p.per100g.sugar,
    salt100g: p.per100g.salt,
    extra: { quantity: p.quantity, countries: p.countries } satisfies OffExtra,
    fetchedAt: now,
  };
  const [row] = await db
    .insert(foods)
    .values(values)
    .onConflictDoUpdate({
      target: [foods.source, foods.sourceId],
      set: { ...values, updatedAt: now },
    })
    .returning({ id: foods.id });
  const id = row!.id;

  await db.delete(portionUnits).where(eq(portionUnits.foodId, id));
  const units = [
    { unit: OFF_UNIT_SERVING, grams: p.servingGrams },
    { unit: OFF_UNIT_PACKAGE, grams: p.packageGrams },
  ].filter((u): u is { unit: string; grams: number } => u.grams !== null && u.grams > 0);
  if (units.length) {
    await db.insert(portionUnits).values(units.map((u) => ({ foodId: id, ...u })));
  }
  return id;
}

type CachedRow = { id: string; fetchedAt: Date | null; extra: unknown };

async function cached(db: AppDb, code: string): Promise<CachedRow | undefined> {
  const [row] = await db
    .select({ id: foods.id, fetchedAt: foods.fetchedAt, extra: foods.extra })
    .from(foods)
    .where(and(eq(foods.source, 'off'), eq(foods.sourceId, code)));
  return row;
}

async function toProduct(
  db: AppDb,
  userId: string,
  barcode: string,
  id: string,
  extra: unknown,
): Promise<BarcodeProduct> {
  const food = await foodDetail(db, userId, id);
  const quantity = (extra as Partial<OffExtra> | null)?.quantity ?? null;
  return { barcode, quantity, complete: hasCompleteNutrition(food.per100g), food };
}

/**
 * Looks a normalised barcode up: cache → OFF → cache. Returns null when OFF doesn't know it.
 * Throws OffError (OFF_BUSY / OFF_UNAVAILABLE) only when there is nothing cached to fall back on.
 */
export async function lookupBarcode(
  db: AppDb,
  off: OffClient,
  userId: string,
  barcode: string,
  now: Date = new Date(),
): Promise<BarcodeProduct | null> {
  const hit = await cached(db, barcode);
  const fresh = hit?.fetchedAt && now.getTime() - hit.fetchedAt.getTime() < OFF_MAX_AGE_MS;
  if (hit && fresh) return toProduct(db, userId, barcode, hit.id, hit.extra);

  const missUntil = notFound.get(barcode);
  if (!hit && missUntil !== undefined && missUntil > now.getTime()) return null;

  try {
    const result = await off.lookup(barcode);
    if (result.status === 'not_found') {
      if (hit) return toProduct(db, userId, barcode, hit.id, hit.extra);
      notFound.set(barcode, now.getTime() + NOT_FOUND_TTL_MS);
      return null;
    }
    const id = await upsertOffFood(db, { ...result.product, code: barcode }, now);
    notFound.delete(barcode);
    return toProduct(db, userId, barcode, id, { quantity: result.product.quantity });
  } catch (err) {
    if (err instanceof OffError && hit) return toProduct(db, userId, barcode, hit.id, hit.extra);
    throw err;
  }
}

/**
 * "Søg også i Open Food Facts": Search-a-licious (Danish products), every hit cached in foods so it
 * can be picked and logged like any other food, and found by the normal live search later.
 */
export async function searchOff(
  db: AppDb,
  off: OffClient,
  query: string,
  limit = 20,
  now: Date = new Date(),
): Promise<FoodSummary[]> {
  const products = await off.search(query, limit);
  const unique = [...new Map(products.map((p) => [p.code, p])).values()];
  if (!unique.length) return [];
  // Don't overwrite a product a barcode scan refreshed recently (it is the more direct source).
  const existing = await db
    .select({ id: foods.id, code: foods.sourceId, fetchedAt: foods.fetchedAt })
    .from(foods)
    .where(
      and(
        eq(foods.source, 'off'),
        inArray(
          foods.sourceId,
          unique.map((p) => p.code),
        ),
        gt(foods.fetchedAt, new Date(now.getTime() - OFF_MAX_AGE_MS)),
      ),
    );
  const fresh = new Map(existing.map((e) => [e.code, e.id]));
  const ids: string[] = [];
  for (const p of unique) ids.push(fresh.get(p.code) ?? (await upsertOffFood(db, p, now)));
  // Read back from the cache, so the list shows exactly what will be logged.
  const rows = await db.select(summaryColumns).from(foods).where(inArray(foods.id, ids));
  const byId = new Map(rows.map((r) => [r.id, toSummary(r)]));
  return ids.map((id) => byId.get(id)).filter((s): s is FoodSummary => s !== undefined);
}
