import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '../src/db/schema.js';
import { autoSynonym } from '../src/fcdb/parse.js';
import type { AppDb } from '../src/services/food-search.js';

type FixtureFood = {
  source_id: string;
  name_da: string;
  name_en: string | null;
  category: string | null;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
  sugar: number | null;
  salt: number | null;
};

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('./fixtures/fcdb-sample.json', import.meta.url)), 'utf8'),
) as { foods: FixtureFood[] };

/** Same rule as data/synonyms.da.csv for the words used in tests. */
const MANUAL_SYNONYMS: Record<string, string> = { rugbrød: '1671', æg: '1664', mælk: '33' };

/**
 * In-memory Postgres (PGlite) with the real migrations and a small set of real FCDB rows.
 * Mirrors what scripts/import-fcdb.ts produces, without network access.
 */
export async function createTestDb(): Promise<{ db: AppDb; close: () => Promise<void> }> {
  const client = new PGlite({ extensions: { pg_trgm, unaccent } });
  const db = drizzle({ client, schema });
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL('../src/db/migrations', import.meta.url)),
  });

  const inserted = await db
    .insert(schema.foods)
    .values(
      fixture.foods.map((f) => ({
        source: 'fcdb',
        sourceId: f.source_id,
        nameDa: f.name_da,
        nameEn: f.name_en,
        category: f.category,
        kcal100g: f.kcal,
        protein100g: f.protein,
        carbs100g: f.carbs,
        fat100g: f.fat,
        fiber100g: f.fiber,
        sugar100g: f.sugar,
        salt100g: f.salt,
      })),
    )
    .returning({
      id: schema.foods.id,
      sourceId: schema.foods.sourceId,
      nameDa: schema.foods.nameDa,
    });

  const idBySource = new Map(inserted.map((r) => [r.sourceId, r.id]));
  const manualWords = new Set(Object.keys(MANUAL_SYNONYMS));
  const synonyms = [
    ...Object.entries(MANUAL_SYNONYMS).map(([synonym, sourceId]) => ({
      foodId: idBySource.get(sourceId) as string,
      synonym,
    })),
    ...inserted.flatMap((r) => {
      const s = autoSynonym(r.nameDa);
      return s && !manualWords.has(s) ? [{ foodId: r.id, synonym: s }] : [];
    }),
  ];
  await db.insert(schema.foodSynonyms).values(synonyms);

  // Same values as data/portion-units.da.csv for the foods in the fixture.
  await db.insert(schema.portionUnits).values([
    { foodId: null, unit: 'spsk', grams: 15 },
    { foodId: null, unit: 'skive', grams: 30 },
    { foodId: idBySource.get('1671') as string, unit: 'skive', grams: 45 },
    { foodId: idBySource.get('1664') as string, unit: 'stk', grams: 60 },
  ]);

  return { db: db as unknown as AppDb, close: () => client.close() };
}
