import * as z from 'zod/mini';
import { Meal } from './diary.js';
import { AiConfidence, AiUnit, LocalTime, ParseItem, SkippedItem } from './parse.js';

/**
 * Beta "refine" (TODO 8.2): correct the review list with a sentence ("nej, det var sødmælk",
 * "kun én skive", "fjern kaffen", "tilføj en banan"). Claude returns an EDIT LIST, never a new
 * list and never nutrition; replaced and added items go through the same matching as a parse.
 */

export const REFINE_TEXT_MAX = 500;
/** Same as one parse (ParseToolInput.items). */
export const REFINE_ITEMS_MAX = 30;

/** A row on the review screen as the client sends it. `index` in the answer = position here. */
export const RefineCurrentItem = z.object({
  /** The shown food name (FCDB/OFF name, or the AI name for a row without a match). */
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(200)),
  grams: z.number().check(z.gt(0), z.maximum(5000)),
  unit: z.optional(z.nullable(z.string().check(z.maxLength(20)))),
  unitCount: z.optional(z.nullable(z.number().check(z.gt(0), z.maximum(100)))),
  /** The matched food, so a new amount can use its household units. */
  foodId: z.optional(z.nullable(z.string().check(z.uuid()))),
});
export type RefineCurrentItem = z.infer<typeof RefineCurrentItem>;

/**
 * POST /api/log/refine. `aiRequestId` (optional) is a row from /api/log/transcribe: the voice
 * correction is then the (possibly edited) transcript and reuses that row, so a spoken
 * correction counts as ONE AI request – like a voice logging.
 */
export const RefineRequest = z.object({
  items: z.array(RefineCurrentItem).check(z.maxLength(REFINE_ITEMS_MAX)),
  correction: z.string().check(z.trim(), z.minLength(1), z.maxLength(REFINE_TEXT_MAX)),
  localTime: LocalTime,
  meal: z.optional(Meal),
  aiRequestId: z.optional(z.string().check(z.uuid())),
});
export type RefineRequest = z.infer<typeof RefineRequest>;

export const REFINE_OPS = ['update_quantity', 'replace_item', 'remove_item', 'add_item'] as const;
export const RefineOp = z.enum(REFINE_OPS);
export type RefineOp = z.infer<typeof RefineOp>;

const optionalText = (max: number) => z.optional(z.nullable(z.string().check(z.maxLength(max))));

/**
 * One edit as Claude returns it (the report_refinements schema). Loose on purpose: the server
 * drops edits that don't make sense (unknown index, missing name or grams) instead of failing.
 */
export const RefineToolEdit = z.object({
  op: RefineOp,
  index: z.optional(z.nullable(z.number())),
  name_da: optionalText(120),
  search_terms: z.optional(z.nullable(z.array(z.string().check(z.trim(), z.maxLength(120))))),
  brand: optionalText(120),
  unit: z.optional(z.nullable(AiUnit)),
  unit_count: z.optional(z.nullable(z.number())),
  grams: z.optional(z.nullable(z.number())),
  confidence: z.optional(z.nullable(AiConfidence)),
});
export type RefineToolEdit = z.infer<typeof RefineToolEdit>;

export const RefineToolInput = z.object({
  edits: z.array(RefineToolEdit).check(z.maxLength(REFINE_ITEMS_MAX)),
  note: optionalText(1000),
});
export type RefineToolInput = z.infer<typeof RefineToolInput>;

const Quantity = z.object({
  grams: z.number(),
  unit: z.optional(z.string()),
  unitCount: z.optional(z.number()),
});

/** What changed. `index` refers to RefineRequest.items. */
export const RefineChange = z.union([
  z.object({ op: z.literal('update_quantity'), index: z.number(), quantity: Quantity }),
  z.object({ op: z.literal('replace_item'), index: z.number(), item: ParseItem }),
  z.object({ op: z.literal('remove_item'), index: z.number() }),
  z.object({ op: z.literal('add_item'), item: ParseItem }),
]);
export type RefineChange = z.infer<typeof RefineChange>;

export const RefineResult = z.object({
  /** The ai_requests row of this correction (not the parse's; saving uses the parse's id). */
  aiRequestId: z.string(),
  /** Set for a spoken correction. */
  transcript: z.optional(z.string()),
  note: z.optional(z.string()),
  changes: z.array(RefineChange),
  /** Added/changed items with grams outside 1–2000 g (not applied). */
  skipped: z.array(SkippedItem),
});
export type RefineResult = z.infer<typeof RefineResult>;
