/**
 * Imports FCDB (Den Danske Fødevaredatabase) into Neon. Idempotent: run it again after a new
 * FCDB version, or after editing data/synonyms.da.csv or data/portion-units.da.csv.
 *
 *   npm run import:fcdb                      # uses data/FCDB_6.1_Dataset.xlsx
 *   npm run import:fcdb -- path/to/file.xlsx
 *
 * Spec: data/info-about-FCDB-and-OFF.md, section 1.6.
 */
import { existsSync, readFileSync } from 'node:fs';
import { and, eq, inArray, sql } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import { createDb } from '../apps/api/src/db/client.js';
import { dataSources, foodSynonyms, foods, portionUnits } from '../apps/api/src/db/schema.js';
import { parseSemicolonCsv } from '../apps/api/src/fcdb/csv.js';
import { type Cell, autoSynonym, parseFcdb, parseFoodGroups } from '../apps/api/src/fcdb/parse.js';

const FILE = process.argv[2] ?? 'data/FCDB_6.1_Dataset.xlsx';
const DATASET = { name: 'fcdb', version: '6.1', doi: '10.11583/DTU.32312844' };
const SYNONYMS_CSV = 'data/synonyms.da.csv';
const PORTIONS_CSV = 'data/portion-units.da.csv';
const CHUNK = 100;

function chunks<T>(items: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function cellValue(v: ExcelJS.CellValue): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'object') {
    if ('result' in v) return (v.result as Cell) ?? null;
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
    if ('text' in v) return String(v.text);
  }
  return String(v);
}

function sheetMatrix(ws: ExcelJS.Worksheet): Cell[][] {
  const rows: Cell[][] = [];
  ws.eachRow({ includeEmpty: true }, (row, r) => {
    const cells: Cell[] = [];
    for (let c = 1; c <= ws.columnCount; c++) cells.push(cellValue(row.getCell(c).value));
    rows[r - 1] = cells;
  });
  return Array.from(rows, (r) => r ?? []);
}

async function main() {
  console.log(`Reading ${FILE} …`);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(FILE);
  const dataTable = wb.getWorksheet('Data_Table');
  const foodSheet = wb.getWorksheet('Food');
  if (!dataTable || !foodSheet) throw new Error('Workbook must contain sheets Data_Table and Food');

  const parsed = parseFcdb(sheetMatrix(dataTable), parseFoodGroups(sheetMatrix(foodSheet)));
  console.log(`Parsed ${parsed.foods.length} foods.`);

  const db = createDb(process.env['DATABASE_URL_UNPOOLED'] ?? process.env['DATABASE_URL']);

  // 1. Foods (upsert on source + source_id)
  const idBySourceId = new Map<string, string>();
  for (const batch of chunks(parsed.foods)) {
    const rows = await db
      .insert(foods)
      .values(batch.map((f) => ({ ...f, source: 'fcdb' })))
      .onConflictDoUpdate({
        target: [foods.source, foods.sourceId],
        set: {
          nameDa: sql`excluded.name_da`,
          nameEn: sql`excluded.name_en`,
          category: sql`excluded.category`,
          kcal100g: sql`excluded.kcal_100g`,
          protein100g: sql`excluded.protein_100g`,
          carbs100g: sql`excluded.carbs_100g`,
          fat100g: sql`excluded.fat_100g`,
          fiber100g: sql`excluded.fiber_100g`,
          sugar100g: sql`excluded.sugar_100g`,
          salt100g: sql`excluded.salt_100g`,
          extra: sql`excluded.extra`,
          updatedAt: sql`now()`,
        },
      })
      .returning({ id: foods.id, sourceId: foods.sourceId });
    for (const r of rows) idBySourceId.set(r.sourceId, r.id);
    process.stdout.write('.');
  }
  console.log(`\nUpserted ${idBySourceId.size} foods.`);

  const nameBySourceId = new Map(parsed.foods.map((f) => [f.sourceId, f.nameDa]));
  /** Resolves a FoodID from a CSV row and checks the name still matches (catches FCDB renames). */
  const resolve = (file: string, foodId: string, expectedName: string): string => {
    const id = idBySourceId.get(foodId);
    const actual = nameBySourceId.get(foodId);
    if (!id) throw new Error(`${file}: FoodID ${foodId} does not exist in FCDB`);
    if (expectedName && actual !== expectedName) {
      throw new Error(`${file}: FoodID ${foodId} is "${actual}", not "${expectedName}"`);
    }
    return id;
  };

  // 2. Synonyms: rebuilt from scratch for FCDB foods (hand-written + automatic).
  //    A hand-written synonym picks THE default food for that word, so automatic synonyms
  //    with the same word are dropped (otherwise every "Rugbrød, …" would tie with it).
  const manualRows: { foodId: string; synonym: string }[] = [];
  if (existsSync(SYNONYMS_CSV)) {
    for (const row of parseSemicolonCsv(readFileSync(SYNONYMS_CSV, 'utf8'))) {
      const synonym = (row['synonym'] ?? '').toLowerCase();
      if (!synonym) continue;
      manualRows.push({
        foodId: resolve(SYNONYMS_CSV, row['food_id'] ?? '', row['fcdb_name'] ?? ''),
        synonym,
      });
    }
  }
  const manualWords = new Set(manualRows.map((r) => r.synonym));
  const autoRows: { foodId: string; synonym: string }[] = [];
  for (const f of parsed.foods) {
    const s = autoSynonym(f.nameDa);
    const id = idBySourceId.get(f.sourceId);
    if (s && id && !manualWords.has(s)) autoRows.push({ foodId: id, synonym: s });
  }
  const synonymRows = [...manualRows, ...autoRows];
  const manualSynonyms = manualRows.length;
  const fcdbIds = [...idBySourceId.values()];
  for (const batch of chunks(fcdbIds, 500)) {
    await db.delete(foodSynonyms).where(inArray(foodSynonyms.foodId, batch));
  }
  for (const batch of chunks(synonymRows, 500)) {
    await db.insert(foodSynonyms).values(batch).onConflictDoNothing();
  }
  console.log(
    `Synonyms: ${synonymRows.length - manualSynonyms} automatic + ${manualSynonyms} from ${SYNONYMS_CSV}.`,
  );

  // 3. Portion units (generic rows have an empty food_id)
  let portions = 0;
  if (existsSync(PORTIONS_CSV)) {
    for (const row of parseSemicolonCsv(readFileSync(PORTIONS_CSV, 'utf8'))) {
      const grams = Number(row['grams']);
      const unit = row['unit'] ?? '';
      if (!unit || !(grams > 0)) throw new Error(`${PORTIONS_CSV}: bad row ${JSON.stringify(row)}`);
      const foodId = row['food_id']
        ? resolve(PORTIONS_CSV, row['food_id'], row['fcdb_name'] ?? '')
        : null;
      await db
        .insert(portionUnits)
        .values({ foodId, unit, grams })
        .onConflictDoUpdate({ target: [portionUnits.foodId, portionUnits.unit], set: { grams } });
      portions++;
    }
  }
  console.log(`Portion units: ${portions} from ${PORTIONS_CSV}.`);

  // 4. Dataset version
  await db
    .insert(dataSources)
    .values(DATASET)
    .onConflictDoUpdate({
      target: dataSources.name,
      set: { version: DATASET.version, doi: DATASET.doi, importedAt: sql`now()` },
    });

  // 5. Summary
  const [{ total } = { total: 0 }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(foods)
    .where(and(eq(foods.source, 'fcdb')));
  console.log('\nSummary');
  console.log(`  FCDB foods in database: ${total}`);
  console.log(
    `  Missing kcal: ${parsed.missing.kcal}, protein: ${parsed.missing.protein}, carbs: ${parsed.missing.carbs}, fat: ${parsed.missing.fat}`,
  );
  console.log(
    `  kcal derived from kJ: ${parsed.derived.kcalFromKj}, salt derived from sodium: ${parsed.derived.saltFromSodium}`,
  );
  console.log(`  Dataset: FCDB v${DATASET.version} (doi ${DATASET.doi})`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
