import * as z from 'zod/mini';
import { Meal } from './diary.js';
import { FoodSource } from './foods.js';

/**
 * AI logging (SPEC.md 8.1, 9.2). Claude only ever returns names and amounts – nutrition
 * always comes from our own database after matching.
 */

/** Household units Claude may use (SPEC.md 9.2 tool schema). */
export const AI_UNITS = [
  'g',
  'ml',
  'stk',
  'skive',
  'kop',
  'glas',
  'spsk',
  'tsk',
  'portion',
  'håndfuld',
] as const;
export const AiUnit = z.enum(AI_UNITS);
export type AiUnit = z.infer<typeof AiUnit>;

export const AiConfidence = z.enum(['high', 'medium', 'low']);
export type AiConfidence = z.infer<typeof AiConfidence>;

/** Beta "multiMeal": how many days back a time word may move an item (TODO 8.5). */
export const MULTI_MEAL_MAX_DAYS_BACK = 7;

/** Items with grams outside this range are not matched; they come back as `skipped` (SPEC.md 9.2.1). */
export const AI_GRAMS_MIN = 1;
export const AI_GRAMS_MAX = 2000;
export const PARSE_TEXT_MAX = 1000;

/** Local wall-clock time from the browser, "YYYY-MM-DDTHH:mm" (seconds optional). */
export const LocalTime = z.string().check(
  z.regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/),
  z.refine((s) => !Number.isNaN(Date.parse(`${s.slice(0, 16)}:00Z`)), 'Ugyldigt tidspunkt'),
);

/**
 * POST /api/log/parse as JSON. `aiRequestId` (M5) is the id returned by /api/log/transcribe:
 * the text is then the (possibly edited) transcript and the parse reuses that ai_requests row,
 * so one voice logging counts as one AI request.
 */
export const ParseRequest = z.object({
  text: z.string().check(z.trim(), z.minLength(1), z.maxLength(PARSE_TEXT_MAX)),
  meal: z.optional(Meal),
  localTime: LocalTime,
  aiRequestId: z.optional(z.string().check(z.uuid())),
});
export type ParseRequest = z.infer<typeof ParseRequest>;

/**
 * The text fields of a multipart POST /api/log/parse (M5: audio and/or text). Text is optional
 * when audio is sent; the route checks that at least one of them is present.
 */
export const ParseFormFields = z.object({
  text: z.optional(z.string().check(z.trim(), z.maxLength(PARSE_TEXT_MAX))),
  meal: z.optional(Meal),
  localTime: LocalTime,
  /**
   * Beta "canteen" (TODO 8.8): "true" on the photo tabs adds canteen/buffet context to the
   * Claude request. Ignored without a photo or without the beta switch.
   */
  canteen: z.optional(z.enum(['true', 'false'])),
});
export type ParseFormFields = z.infer<typeof ParseFormFields>;

/** Voice limits (SPEC.md 9.5). The size stays below Vercel's 4.5 MB request body limit. */
export const AUDIO_MAX_BYTES = 4 * 1024 * 1024;
export const AUDIO_MAX_SECONDS = 60;

/**
 * Photo limits (SPEC.md F4 "Billede", 9.5). The browser scales photos to at most 1568 px on the
 * longest side as JPEG ~0.8 (typically 0.2–0.8 MB); anything over 4 MB after that is rejected.
 * Image + audio together must stay under LOG_UPLOAD_MAX_BYTES so the whole multipart request is
 * below Vercel's 4.5 MB body limit (the rest is room for the multipart framing and text fields).
 */
export const IMAGE_MAX_BYTES = 4 * 1024 * 1024;
export const IMAGE_MAX_EDGE = 1568;
export const IMAGE_JPEG_QUALITY = 0.8;
export const LOG_UPLOAD_MAX_BYTES = 4_300_000;

/** POST /api/log/transcribe (multipart field `audio`) → the transcript to show and edit. */
export const TranscribeResponse = z.object({
  transcript: z.string(),
  aiRequestId: z.string(),
});
export type TranscribeResponse = z.infer<typeof TranscribeResponse>;

const optionalText = (max: number) => z.optional(z.nullable(z.string().check(z.maxLength(max))));

/**
 * What Claude returns (the report_food_items schema, SPEC.md 9.2). Unknown fields – nutrition
 * values included – are dropped. Shapes and enums are strict; numbers are only checked loosely
 * here ("200 ml" comes back as unit_count 200) and sanitised during matching, so one odd value
 * never fails the whole answer.
 */
export const ParseToolItem = z.object({
  name_da: z.string().check(z.trim(), z.minLength(1), z.maxLength(120)),
  search_terms: z.optional(z.nullable(z.array(z.string().check(z.trim(), z.maxLength(120))))),
  brand: optionalText(120),
  unit: z.optional(z.nullable(AiUnit)),
  unit_count: z.optional(z.nullable(z.number())),
  grams: z.number(),
  confidence: AiConfidence,
  /** Beta "multiMeal" only: 0 = today, -1 = yesterday … (sanitised by the server). */
  date_offset: z.optional(z.nullable(z.number())),
  /** Beta "multiMeal" only: the meal the user named for this item. */
  meal: z.optional(z.nullable(Meal)),
});
export type ParseToolItem = z.infer<typeof ParseToolItem>;

export const ParseToolInput = z.object({
  items: z.array(ParseToolItem).check(z.maxLength(30)),
  note: optionalText(1000),
  no_food_reason: optionalText(1000),
});
export type ParseToolInput = z.infer<typeof ParseToolInput>;

const Macros = z.object({
  kcal: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
});

/** A food from our database proposed for an AI item (SPEC.md 8.1). */
export const FoodCandidate = z.object({
  foodId: z.string(),
  name: z.string(),
  source: FoodSource,
  score: z.number().check(z.minimum(0), z.maximum(1)),
  per100g: Macros,
  /** Nutrition for the item's proposed grams. */
  computed: Macros,
  /** FCDB food group (foods.category); null/missing for OFF. Only used for wording (units.ts). */
  category: z.optional(z.nullable(z.string())),
});
export type FoodCandidate = z.infer<typeof FoodCandidate>;

export const ParseItem = z.object({
  aiName: z.string(),
  quantity: z.object({
    grams: z.number(),
    unit: z.optional(z.string()),
    unitCount: z.optional(z.number()),
  }),
  aiConfidence: AiConfidence,
  match: z.nullable(FoodCandidate),
  alternatives: z.array(FoodCandidate),
  needsReview: z.boolean(),
  /**
   * Beta "multiMeal" (TODO 8.5): days back from today (-7..-1) when the user said so
   * ("i går aftes"). Missing = the chosen date.
   */
  dateOffset: z.optional(
    z.number().check(z.int(), z.minimum(-MULTI_MEAL_MAX_DAYS_BACK), z.maximum(0)),
  ),
  /** Beta "multiMeal": the meal the user named for this item. Missing = the chosen meal. */
  meal: z.optional(Meal),
});
export type ParseItem = z.infer<typeof ParseItem>;

/** An AI item we did not take along because its grams are not believable for one item. */
export const SkippedItem = z.object({
  aiName: z.string(),
  grams: z.number(),
  reason: z.enum(['grams_out_of_range']),
});
export type SkippedItem = z.infer<typeof SkippedItem>;

export const ParseResult = z.object({
  aiRequestId: z.string(),
  transcript: z.optional(z.string()),
  note: z.optional(z.string()),
  /** Set when Claude found no food in the input ("jeg gik en tur"). items is then empty. */
  noFoodReason: z.optional(z.string()),
  items: z.array(ParseItem),
  /** Items left out (grams outside 1–2000 g); the review screen tells the user. */
  skipped: z.array(SkippedItem),
});
export type ParseResult = z.infer<typeof ParseResult>;

/** Match score below this (or low AI confidence) shows "Er det rigtigt?" (SPEC.md 9.3). */
export const NEEDS_REVIEW_SCORE = 0.45;

export function needsReview(aiConfidence: AiConfidence, score: number | null): boolean {
  return aiConfidence === 'low' || score === null || score < NEEDS_REVIEW_SCORE;
}
