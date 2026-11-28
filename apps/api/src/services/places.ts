import { and, desc, eq, sql } from 'drizzle-orm';
import { PLACES_MAX, type Place } from '@mundfuld/shared';
import { places } from '../db/schema.js';
import { userHasBeta } from './beta.js';
import type { AppDb } from './food-search.js';

/**
 * Places (beta "canteen", TODO 8.8): canteens the user saved by name. Diary entries saved with
 * a place carry place_id; GET /api/foods/recent?placeId= then lists that place's foods first.
 */
export class PlaceError extends Error {
  constructor(
    readonly status: 403 | 404 | 409,
    readonly code: 'FORBIDDEN' | 'NOT_FOUND' | 'TOO_MANY',
    message: string,
  ) {
    super(message);
  }
}

export const PLACE_MESSAGES = {
  forbidden: 'Slå "Kantine-tilstand" til under Indstillinger → Beta-features først.',
  notFound: 'Stedet findes ikke.',
  tooMany: `Du kan højst gemme ${PLACES_MAX} steder. Slet et sted, du ikke bruger.`,
  invalid: 'Giv stedet et navn (højst 60 tegn).',
} as const;

type PlaceRow = typeof places.$inferSelect;

function toPlace(r: Pick<PlaceRow, 'id' | 'name' | 'lastUsedAt'>): Place {
  return { id: r.id, name: r.name, lastUsedAt: r.lastUsedAt?.toISOString() ?? null };
}

export async function requireCanteen(db: AppDb, userId: string): Promise<void> {
  if (!(await userHasBeta(db, userId, 'canteen'))) {
    throw new PlaceError(403, 'FORBIDDEN', PLACE_MESSAGES.forbidden);
  }
}

/** Most recently used first; never-used places after them, newest first. */
export async function listPlaces(db: AppDb, userId: string): Promise<Place[]> {
  const rows = await db
    .select({ id: places.id, name: places.name, lastUsedAt: places.lastUsedAt })
    .from(places)
    .where(eq(places.userId, userId))
    .orderBy(sql`${places.lastUsedAt} desc nulls last`, desc(places.createdAt));
  return rows.map(toPlace);
}

/** Creates a place; a name the user already has (case-insensitive) returns that place. */
export async function createPlace(
  db: AppDb,
  userId: string,
  name: string,
): Promise<{ place: Place; created: boolean }> {
  const [existing] = await db
    .select({ id: places.id, name: places.name, lastUsedAt: places.lastUsedAt })
    .from(places)
    .where(and(eq(places.userId, userId), sql`lower(${places.name}) = lower(${name})`));
  if (existing) return { place: toPlace(existing), created: false };
  const [count] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(places)
    .where(eq(places.userId, userId));
  if ((count?.n ?? 0) >= PLACES_MAX) throw new PlaceError(409, 'TOO_MANY', PLACE_MESSAGES.tooMany);
  const [row] = await db
    .insert(places)
    .values({ userId, name })
    .onConflictDoNothing()
    .returning({ id: places.id, name: places.name, lastUsedAt: places.lastUsedAt });
  if (row) return { place: toPlace(row), created: true };
  // Lost a race against the same name: return the other insert's row.
  const [raced] = await db
    .select({ id: places.id, name: places.name, lastUsedAt: places.lastUsedAt })
    .from(places)
    .where(and(eq(places.userId, userId), eq(places.name, name)));
  if (!raced) throw new PlaceError(404, 'NOT_FOUND', PLACE_MESSAGES.notFound);
  return { place: toPlace(raced), created: false };
}

/** Entries keep their food; their place_id becomes NULL (ON DELETE SET NULL). */
export async function deletePlace(db: AppDb, userId: string, id: string): Promise<void> {
  const deleted = await db
    .delete(places)
    .where(and(eq(places.id, id), eq(places.userId, userId)))
    .returning({ id: places.id });
  if (!deleted.length) throw new PlaceError(404, 'NOT_FOUND', PLACE_MESSAGES.notFound);
}

/** Marks the user's own place as used now; false when it is not theirs (or gone). */
export async function touchPlace(db: AppDb, userId: string, id: string): Promise<boolean> {
  const updated = await db
    .update(places)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(places.id, id), eq(places.userId, userId)))
    .returning({ id: places.id });
  return updated.length > 0;
}
