// Writes apps/api/test/fixtures/demo-foods.json: the real FCDB rows (from the imported foods
// table in Neon) for every food the demo seed uses, and fails if a FoodID is missing, renamed
// or incomplete. Run after changing services/demo-plan.ts or importing a new FCDB version:
//   npx tsx --conditions=@mundfuld/source --env-file=.env scripts/export-demo-foods.ts
import { writeFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { DEMO_FOODS } from '../apps/api/src/services/demo-plan.js';

const url = process.env['DATABASE_URL'];
if (!url) throw new Error('DATABASE_URL is not set');
const sql = neon(url);
const ids = Object.values(DEMO_FOODS).map((f) => f.id);
const rows = await sql`
  select source_id, name_da, name_en, category,
    kcal_100g::float8 as kcal, protein_100g::float8 as protein, carbs_100g::float8 as carbs,
    fat_100g::float8 as fat, fiber_100g::float8 as fiber, sugar_100g::float8 as sugar,
    salt_100g::float8 as salt
  from foods where source = 'fcdb' and source_id = any(${ids}) order by source_id::int`;

const problems: string[] = [];
for (const f of Object.values(DEMO_FOODS)) {
  const r = rows.find((x) => x['source_id'] === f.id);
  if (!r) problems.push(`missing FoodID ${f.id} (${f.name})`);
  else if (r['name_da'] !== f.name) problems.push(`FoodID ${f.id} is now "${r['name_da']}"`);
  else if ([r['kcal'], r['protein'], r['carbs'], r['fat']].some((v) => v === null)) {
    problems.push(`FoodID ${f.id} has incomplete nutrition`);
  }
}
if (problems.length > 0) throw new Error(problems.join('\n'));

const [source] = await sql`select version from data_sources where name = 'fcdb'`;
const note =
  `Real rows exported from FCDB v${String(source?.['version'])} (CC BY 4.0) – the foods the ` +
  'demo seed uses (services/demo-plan.ts). Do not edit values; regenerate with ' +
  'scripts/export-demo-foods.ts.';
writeFileSync(
  'apps/api/test/fixtures/demo-foods.json',
  `${JSON.stringify({ note, foods: rows }, null, 2)}\n`,
);
console.log(`Wrote ${rows.length} demo foods.`);
