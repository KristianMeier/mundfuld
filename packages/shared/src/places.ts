import * as z from 'zod/mini';
import { FoodSummary } from './foods.js';

/**
 * Places (beta "canteen", TODO 8.8): a canteen the user saved by name. Entries saved with a
 * place carry its id, so "Seneste" can show what the user ate there first next time.
 */
export const PLACES_MAX = 20;
export const PLACE_NAME_MAX = 60;

export const Place = z.object({
  id: z.string(),
  name: z.string(),
  /** Last time entries were saved with this place; null = never used. */
  lastUsedAt: z.nullable(z.string()),
});
export type Place = z.infer<typeof Place>;

/** GET /api/places: most recently used first. */
export const PlacesResponse = z.object({ places: z.array(Place) });
export type PlacesResponse = z.infer<typeof PlacesResponse>;

/** POST /api/places. An existing name (case-insensitive) returns that place instead. */
export const NewPlaceInput = z.object({
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(PLACE_NAME_MAX)),
});
export type NewPlaceInput = z.infer<typeof NewPlaceInput>;

/** GET /api/foods/recent?placeId= */
export const RecentFoodsQuery = z.object({ placeId: z.optional(z.string().check(z.uuid())) });

/**
 * GET /api/foods/recent. With `placeId`, the first `fromPlace` items are the foods logged at
 * that place (most recent first); the rest follow as usual.
 */
export const RecentFoodsResponse = z.object({
  items: z.array(FoodSummary),
  fromPlace: z.number(),
});
export type RecentFoodsResponse = z.infer<typeof RecentFoodsResponse>;
