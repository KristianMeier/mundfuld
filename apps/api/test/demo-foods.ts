import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { foods } from '../src/db/schema.js';
import type { AppDb } from '../src/services/food-search.js';

export type DemoFixtureFood = {
  source_id: string;
  name_da: string;
  name_en: string | null;
  category: string | null;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  sugar: number | null;
  salt: number | null;
};

/** Real FCDB rows for every food the demo seed uses (exported from the imported foods table). */
export const demoFixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('./fixtures/demo-foods.json', import.meta.url)), 'utf8'),
) as { foods: DemoFixtureFood[] };

/** Adds the demo foods to a test database (skips the ones fcdb-sample.json already has). */
export async function insertDemoFoods(db: AppDb): Promise<void> {
  await db
    .insert(foods)
    .values(
      demoFixture.foods.map((f) => ({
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
    .onConflictDoNothing();
}
