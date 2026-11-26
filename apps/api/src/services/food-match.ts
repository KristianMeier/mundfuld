import {
  type FoodCandidate,
  type FoodSummary,
  type ParseItem,
  type ParseToolItem,
  type PortionUnit,
  gramsFromUnit,
  hasCompleteNutrition,
  needsReview,
  nutritionForGrams,
  round1,
} from '@mundfuld/shared';
import { portionUnitsFor } from './diary.js';
import { type AppDb, type FoodHit, searchFoodHits } from './food-search.js';

/**
 * Matching of AI items against our own database (SPEC.md 9.3) and amount calculation (9.4).
 * Nutrition always comes from the matched food, never from Claude.
 */

const MAX_ALTERNATIVES = 5;
const HITS_PER_QUERY = 8;
const MAX_SEARCH_TERMS = 4;
/** search_terms are Claude's guesses; the main name wins a tie. */
const SEARCH_TERM_FACTOR = 0.95;

/** Lowercase, no accents (å → a, é → e; æ and ø stay), single spaces. */
export function normalizeName(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim();
}

function head(s: string): string {
  return normalizeName(s.split(',')[0] ?? s);
}

function firstWord(s: string): string {
  return s.split(' ')[0] ?? s;
}

/** Rough Danish singular: "frikadeller" → "frikadell", so it is found in "frikadelle". */
function stem(s: string): string {
  return s.length > 5 ? s.replace(/(er|r|e)$/, '') : s;
}

/**
 * Turns a trigram search hit into a match score 0–1 for an AI item. The search score alone is
 * too generous for AI matching: word_similarity gives "frikadelle" a perfect score for
 * "Sandwich med frikadelle, …" and a high one for "Fiskefrikadelle". FCDB has no ordinary
 * frikadeller, so such hits must end up below the review threshold, not as a confident match.
 *
 *  - exact name/synonym match                       → 1
 *  - same head ("rugbrød" ↔ "Rugbrød, lyst")        → at least 0.8
 *  - head starts with the query word or vice versa  → search score × 0.9
 *  - query is part of a longer word or phrase       → search score × 0.4 (below review)
 *  - other fuzzy hits ("flæskesteg" ↔ "Flæskesvær")   → search score × 0.6
 */
export function matchScore(query: string, hit: FoodHit): number {
  if (hit.exact) return 1;
  const base = hit.food.score;
  const q = head(query);
  const h = head(hit.food.name);
  if (!q) return base * 0.5;
  if (h === q) return Math.max(0.8, base);
  // "pasta" → "Pasta kogt" (whole words only: "smør" must not favour "Smørbart …").
  if (h.startsWith(`${q} `) || q.startsWith(`${h} `)) return base * 0.9;
  // Compounds and phrases: "Fiskefrikadelle", "Sandwich med frikadelle", "kakao" in "kakaomælk".
  if (h.includes(q) || q.includes(h) || h.includes(stem(q))) return base * 0.4;
  return base * 0.6;
}

/**
 * The food is plausibly what Claude named, not a substitute: same head or first word
 * ("kaffe, sort" ↔ "Kaffe, drikkeklar"), or a one-word compound ending in the name
 * ("mælk, let" ↔ "Letmælk"). "chokoladebar" ↔ "Chokolade, mørk" is a substitute.
 */
export function isRelated(aiName: string, foodName: string): boolean {
  const q = head(aiName);
  const h = head(foodName);
  if (!q || !h) return false;
  if (h === q || h.startsWith(`${q} `) || q.startsWith(`${h} `)) return true;
  // One-word compounds: "letmælk" is a mælk, a "hamburger" is a burger.
  if (!h.includes(' ') && h.endsWith(q)) return true;
  if (!q.includes(' ') && !h.includes(' ') && q.endsWith(h)) return true;
  return firstWord(q) === firstWord(h);
}

/**
 * A hit found only through Claude's search_terms that is unrelated to the item name is a
 * substitute ("frikadelle" → "Kødboller"): it may be proposed, but never as a confident match.
 */
const SUBSTITUTE_MAX_SCORE = 0.4;

type Ranked = { food: FoodSummary; score: number; order: number };

/** Searches name_da + search_terms and returns complete foods, best first. */
export async function rankCandidates(db: AppDb, item: ParseToolItem): Promise<Ranked[]> {
  const queries = [
    item.name_da,
    ...(item.search_terms ?? []).slice(0, MAX_SEARCH_TERMS),
    // A brand name is mostly not in FCDB, but "Cocio" may be a synonym one day.
    ...(item.brand ? [item.brand] : []),
  ]
    .map((q) => q.trim())
    .filter((q, i, all) => q && all.findIndex((x) => normalizeName(x) === normalizeName(q)) === i);

  const results = await Promise.all(queries.map((q) => searchFoodHits(db, q, HITS_PER_QUERY)));
  const byId = new Map<string, Ranked>();
  let order = 0;
  results.forEach((hits, qi) => {
    const query = queries[qi] as string;
    const factor = qi === 0 ? 1 : SEARCH_TERM_FACTOR;
    for (const hit of hits) {
      // Foods without kcal/protein/carbs/fat can't be saved, so they are never proposed.
      if (!hasCompleteNutrition(hit.food.per100g)) continue;
      let score = matchScore(query, hit) * factor;
      if (qi > 0 && !isRelated(item.name_da, hit.food.name)) {
        score = Math.min(score, SUBSTITUTE_MAX_SCORE);
      }
      score = Math.round(score * 1000) / 1000;
      const prev = byId.get(hit.food.id);
      if (!prev) byId.set(hit.food.id, { food: hit.food, score, order: order++ });
      else if (score > prev.score) prev.score = score;
    }
  });
  return [...byId.values()].sort((a, b) => b.score - a.score || a.order - b.order);
}

/** Same limit as diary entries (NewEntriesInput.unitCount). */
const MAX_UNIT_COUNT = 100;

/** A household unit and count worth showing ('2 skiver'); g/ml and odd counts are ignored. */
export function householdUnit(item: ParseToolItem): { unit: string; count: number } | null {
  const count = item.unit_count;
  if (!item.unit || item.unit === 'g' || item.unit === 'ml') return null;
  if (typeof count !== 'number' || !(count > 0) || count > MAX_UNIT_COUNT) return null;
  return { unit: item.unit, count };
}

/** grams = unit_count × unit grams when the unit is known for the food (SPEC.md 9.4). */
export function resolveGrams(item: ParseToolItem, units: PortionUnit[]): number {
  const household = householdUnit(item);
  if (household) {
    const unit = units.find((u) => u.unit === household.unit);
    if (unit) return gramsFromUnit(household.count, unit.grams);
  }
  return round1(item.grams);
}

function candidate(r: Ranked, grams: number): FoodCandidate {
  const p = r.food.per100g;
  const per100g = {
    kcal: p.kcal ?? 0,
    protein: p.protein ?? 0,
    carbs: p.carbs ?? 0,
    fat: p.fat ?? 0,
  };
  return {
    foodId: r.food.id,
    name: r.food.name,
    source: r.food.source === 'off' ? 'off' : 'fcdb',
    score: Math.min(1, Math.max(0, r.score)),
    per100g,
    computed: nutritionForGrams(per100g, grams),
  };
}

export async function matchItem(db: AppDb, item: ParseToolItem): Promise<ParseItem> {
  const ranked = await rankCandidates(db, item);
  const best = ranked[0];
  const units = best ? await portionUnitsFor(db, best.food.id) : [];
  const grams = resolveGrams(item, units);
  const household = householdUnit(item);
  return {
    aiName: item.name_da,
    quantity: {
      grams,
      ...(household ? { unit: household.unit, unitCount: household.count } : {}),
    },
    aiConfidence: item.confidence,
    match: best ? candidate(best, grams) : null,
    alternatives: ranked.slice(1, 1 + MAX_ALTERNATIVES).map((r) => candidate(r, grams)),
    needsReview: needsReview(item.confidence, best?.score ?? null),
  };
}

export async function matchItems(db: AppDb, items: ParseToolItem[]): Promise<ParseItem[]> {
  return Promise.all(items.map((item) => matchItem(db, item)));
}
