import { sql } from 'drizzle-orm';
import {
  check,
  index,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * M1 tables: food data only. User-owned tables (profiles, diary, …) arrive with auth in M2.
 * Fuzzy search indexes use f_unaccent() from migration 0000 (unaccent() itself is not IMMUTABLE).
 */

const nutrient = (name: string) => numeric(name, { mode: 'number' });

export const foods = pgTable(
  'foods',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    source: text('source').notNull(),
    sourceId: text('source_id').notNull(),
    nameDa: text('name_da').notNull(),
    nameEn: text('name_en'),
    brand: text('brand'),
    category: text('category'),
    kcal100g: nutrient('kcal_100g'),
    protein100g: nutrient('protein_100g'),
    carbs100g: nutrient('carbs_100g'),
    fat100g: nutrient('fat_100g'),
    fiber100g: nutrient('fiber_100g'),
    sugar100g: nutrient('sugar_100g'),
    salt100g: nutrient('salt_100g'),
    extra: jsonb('extra'),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('foods_source_source_id_uq').on(t.source, t.sourceId),
    check('foods_source_ck', sql`${t.source} in ('fcdb', 'off', 'custom')`),
    index('foods_name_da_trgm_idx').using('gin', sql`f_unaccent(lower(${t.nameDa})) gin_trgm_ops`),
  ],
);

export const foodSynonyms = pgTable(
  'food_synonyms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    foodId: uuid('food_id')
      .notNull()
      .references(() => foods.id, { onDelete: 'cascade' }),
    synonym: text('synonym').notNull(),
  },
  (t) => [
    unique('food_synonyms_food_synonym_uq').on(t.foodId, t.synonym),
    index('food_synonyms_trgm_idx').using('gin', sql`f_unaccent(lower(${t.synonym})) gin_trgm_ops`),
  ],
);

/** Danish household units. food_id null = generic unit (e.g. 'spsk' = 15 g). */
export const portionUnits = pgTable(
  'portion_units',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    foodId: uuid('food_id').references(() => foods.id, { onDelete: 'cascade' }),
    unit: text('unit').notNull(),
    grams: numeric('grams', { mode: 'number' }).notNull(),
  },
  (t) => [
    unique('portion_units_food_unit_uq').on(t.foodId, t.unit).nullsNotDistinct(),
    check('portion_units_grams_ck', sql`${t.grams} > 0`),
  ],
);

/** Which version of each external dataset is imported (shown as "Data fra FCDB v6.1"). */
export const dataSources = pgTable('data_sources', {
  name: text('name').primaryKey(),
  version: text('version').notNull(),
  doi: text('doi'),
  importedAt: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow(),
});
