import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { foods } from '../src/db/schema.js';
import type { AppDb } from '../src/services/food-search.js';

type FixtureFood = { source_id: string; kcal: number; protein: number; carbs: number; fat: number };

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('./fixtures/fcdb-sample.json', import.meta.url)), 'utf8'),
) as { foods: FixtureFood[] };

/** Real FCDB per-100 g values from the fixture, for computing expected results in tests. */
export function per100(sourceId: string): FixtureFood {
  const f = fixture.foods.find((x) => x.source_id === sourceId);
  if (!f) throw new Error(`FoodID ${sourceId} is not in the fixture`);
  return f;
}

/** Looks up our uuid for an FCDB FoodID in the test database. */
export async function foodId(db: AppDb, sourceId: string): Promise<string> {
  const [row] = await db.select({ id: foods.id }).from(foods).where(eq(foods.sourceId, sourceId));
  if (!row) throw new Error(`FoodID ${sourceId} is not in the test database`);
  return row.id;
}
