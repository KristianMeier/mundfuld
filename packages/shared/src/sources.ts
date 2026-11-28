import * as z from 'zod/mini';
import { FoodSource, Per100g } from './foods.js';

/**
 * Beta "sources" (TODO 8.1 "Hvor kommer tallet fra?"): where a food's nutrition values come from.
 * GET /api/foods/:id/source. Missing values stay null ("Ikke oplyst i kilden"), never 0.
 */

/** The FCDB dataset as cited in data/README.md. */
export const FCDB_DATASET = {
  name: 'Den Danske Fødevaredatabase',
  publisher: 'DTU',
  version: '6.1',
  doiUrl: 'https://doi.org/10.11583/DTU.32312844',
} as const;

/** The public product page on Open Food Facts for a (normalised) barcode. */
export function offProductUrl(barcode: string): string {
  return `https://world.openfoodfacts.org/product/${encodeURIComponent(barcode)}`;
}

export const FoodSourceInfo = z.object({
  foodId: z.string(),
  name: z.string(),
  source: FoodSource,
  /** Straight from the source; null = not provided by the source. */
  per100g: Per100g,
  /** Set for FCDB foods. */
  fcdb: z.nullable(
    z.object({
      /** FCDB's own FoodID. */
      foodId: z.string(),
      /** FCDB food group (fødevaregruppe). */
      foodGroup: z.nullable(z.string()),
      /** Dataset version as imported (data_sources), e.g. "6.1". */
      version: z.string(),
      doiUrl: z.string(),
    }),
  ),
  /** Set for Open Food Facts products. */
  off: z.nullable(
    z.object({
      barcode: z.string(),
      productUrl: z.string(),
      /** Last lookup at Open Food Facts (ISO), null if unknown. */
      fetchedAt: z.nullable(z.string()),
    }),
  ),
});
export type FoodSourceInfo = z.infer<typeof FoodSourceInfo>;
