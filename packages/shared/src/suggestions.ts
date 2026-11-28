import * as z from 'zod/mini';
import { IsoDate } from './diary.js';
import { FoodSummary } from './foods.js';

/**
 * Beta "whatsMissing" (TODO 8.10): "Hvad mangler jeg i dag?". When the protein target is not
 * reached, foods with much protein per kcal that fit the kcal left. Computed in the backend
 * from FCDB (and the user's favourites) – no Claude call; the client words it from a template.
 * Never a suggestion to eat less: with no kcal left there are simply no suggestions.
 */

export const ProteinSuggestionsQuery = z.object({ date: IsoDate });

/**
 * - suggestions: protein target not reached, here are foods that fit
 * - reached: protein target reached
 * - no_target: no protein target set
 * - no_room: kcal target reached (no suggestions)
 * - none: nothing fits what is left
 */
export const SuggestionStatus = z.enum(['suggestions', 'reached', 'no_target', 'no_room', 'none']);
export type SuggestionStatus = z.infer<typeof SuggestionStatus>;

export const ProteinSuggestion = z.object({
  food: FoodSummary,
  grams: z.number(),
  /** For `grams`, from the food's own values. */
  kcal: z.number(),
  protein: z.number(),
  /** One of the user's favourites (otherwise an everyday FCDB food). */
  favorite: z.boolean(),
});
export type ProteinSuggestion = z.infer<typeof ProteinSuggestion>;

export const ProteinSuggestions = z.object({
  date: z.string(),
  status: SuggestionStatus,
  /** Grams of protein left to the target (null without a target). */
  proteinLeft: z.nullable(z.number()),
  /** kcal left to the target (incl. burned with beta "garmin"); null without a kcal target. */
  kcalLeft: z.nullable(z.number()),
  suggestions: z.array(ProteinSuggestion),
});
export type ProteinSuggestions = z.infer<typeof ProteinSuggestions>;
