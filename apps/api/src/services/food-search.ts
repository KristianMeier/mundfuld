import { type SQL, and, eq, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type { FoodSummary } from '@mundfuld/shared';
import type * as schema from '../db/schema.js';
import { foodSynonyms, foods } from '../db/schema.js';

/** Any Drizzle Postgres database with our schema (Neon in production, PGlite in tests). */
export type AppDb = PgDatabase<PgQueryResultHKT, typeof schema>;

const norm = (value: SQL | string) => sql`f_unaccent(lower(${value}))`;

/**
 * Fuzzy, accent-insensitive search in our own database (FCDB + cached OFF products).
 * Never calls Open Food Facts (see info-about-FCDB-and-OFF.md, section 2.5).
 *
 * Ranking, in order:
 *  1. exact match on the name or a synonym (hand-written synonyms pick the default food for a word)
 *  2. best trigram score of name similarity, word similarity and synonym similarity
 *  3. name starts with the query ("leverpostej" -> "Leverpostej, fedtreduceret")
 *  4. shorter (more generic) names first
 */
export async function searchFoods(db: AppDb, query: string, limit = 20): Promise<FoodSummary[]> {
  return (await searchFoodHits(db, query, limit)).map((h) => h.food);
}

export type FoodHit = {
  food: FoodSummary;
  /** The query equals the food name or one of its synonyms (after unaccent + lower). */
  exact: boolean;
};

/** Same as searchFoods, but also says whether a hit was an exact name/synonym match. */
export async function searchFoodHits(db: AppDb, query: string, limit = 20): Promise<FoodHit[]> {
  const q = sql`${norm(query)}`;
  const name = norm(sql`${foods.nameDa}`);
  const syn = norm(sql`${foodSynonyms.synonym}`);

  const synonymMatches = db
    .select({
      foodId: foodSynonyms.foodId,
      synScore: sql<number>`max(similarity(${syn}, ${q}))`.as('syn_score'),
      synExact: sql<boolean>`bool_or(${syn} = ${q})`.as('syn_exact'),
    })
    .from(foodSynonyms)
    .where(sql`${syn} % ${q}`)
    .groupBy(foodSynonyms.foodId)
    .as('syn');

  const base = sql<number>`greatest(similarity(${name}, ${q}), word_similarity(${q}, ${name}), coalesce(${synonymMatches.synScore}, 0))`;
  const exact = sql<boolean>`(${name} = ${q} or coalesce(${synonymMatches.synExact}, false))`;
  const prefix = sql<boolean>`starts_with(${name}, ${q})`;

  const rows = await db
    .select({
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
      score: sql<number>`least(1, ${base})::float8`,
      exact: sql<boolean>`${exact}`,
    })
    .from(foods)
    .leftJoin(synonymMatches, eq(synonymMatches.foodId, foods.id))
    .where(and(sql`(${name} % ${q} or ${q} <% ${name} or ${synonymMatches.foodId} is not null)`))
    .orderBy(
      sql`${exact} desc`,
      sql`${base} desc`,
      sql`${prefix} desc`,
      sql`length(${foods.nameDa})`,
    )
    .limit(limit);

  return rows.map((r) => ({
    exact: r.exact === true,
    food: {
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
      score: Math.round(Number(r.score) * 1000) / 1000,
    },
  }));
}
