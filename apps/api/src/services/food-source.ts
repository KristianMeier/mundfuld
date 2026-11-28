import { eq } from 'drizzle-orm';
import { FCDB_DATASET, type FoodSourceInfo, offProductUrl } from '@mundfuld/shared';
import { dataSources, foods } from '../db/schema.js';
import { DiaryError, summaryColumns, toSummary } from './diary.js';
import type { AppDb } from './food-search.js';

/**
 * Beta "sources" (TODO 8.1): where a food's numbers come from. Values come straight from the
 * foods row; a missing value stays null (the client shows "Ikke oplyst i kilden", never 0).
 */
export async function foodSourceInfo(db: AppDb, foodId: string): Promise<FoodSourceInfo> {
  const [row] = await db
    .select({ ...summaryColumns, sourceId: foods.sourceId, fetchedAt: foods.fetchedAt })
    .from(foods)
    .where(eq(foods.id, foodId));
  if (!row) throw new DiaryError(404, 'NOT_FOUND', 'Varen findes ikke.');
  const s = toSummary(row);
  let fcdb: FoodSourceInfo['fcdb'] = null;
  if (s.source === 'fcdb') {
    const [dataset] = await db
      .select({ version: dataSources.version })
      .from(dataSources)
      .where(eq(dataSources.name, 'fcdb'));
    fcdb = {
      foodId: row.sourceId,
      foodGroup: s.category,
      version: dataset?.version ?? FCDB_DATASET.version,
      doiUrl: FCDB_DATASET.doiUrl,
    };
  }
  const off: FoodSourceInfo['off'] =
    s.source === 'off'
      ? {
          barcode: row.sourceId,
          productUrl: offProductUrl(row.sourceId),
          fetchedAt: row.fetchedAt ? row.fetchedAt.toISOString() : null,
        }
      : null;
  return { foodId: s.id, name: s.name, source: s.source, per100g: s.per100g, fcdb, off };
}
