/**
 * Beta "recipes" evals (TODO 8.7): a pasted Danish recipe → the REAL model's ingredients,
 * amounts and servings, through the same code as POST /api/recipes/parse (matchRecipe + FCDB
 * matching). Cases in cases.jsonl with mode "recipe". Costs API calls – run manually, only the
 * ids you need. Ranges are amounts for the whole recipe, never nutrition values.
 */
import type { ParseItem, RecipeParseResult } from '@mundfuld/shared';
import type { FoodParser } from '../apps/api/src/services/claude.js';
import { normalizeName } from '../apps/api/src/services/food-match.js';
import type { AppDb } from '../apps/api/src/services/food-search.js';
import { matchRecipe } from '../apps/api/src/services/recipes.js';

export type RecipeExpect = {
  name: string;
  aliases?: string[];
  /** Total amount of the ingredient in the whole recipe (grams). */
  grams: [number, number];
  /** Substrings of acceptable FCDB names. */
  fcdb?: string[];
};

export type RecipeCase = {
  id: string;
  category: string;
  mode: 'recipe';
  text: string;
  tests?: string;
  /** Expected servings; null = the recipe doesn't say (servingsStated must be false). */
  servings: number | null;
  expect: RecipeExpect[];
  /** Ingredients that may be there but are not required (water, salt, pepper, garnish). */
  allow?: string[];
};

type Matched = {
  expect: RecipeExpect;
  item: ParseItem | null;
  gramsOk: boolean;
  matchOk: boolean | null;
};

export type RecipeCaseResult = {
  c: RecipeCase;
  result?: Omit<RecipeParseResult, 'aiRequestId'>;
  matched: Matched[];
  extra: ParseItem[];
  servingsOk: boolean;
  error?: string;
  ms: number;
  inputTokens: number;
  outputTokens: number;
  inputDetail: { uncached: number; cacheWrite: number; cacheRead: number };
};

const words = (e: { name: string; aliases?: string[] }) =>
  [e.name, ...(e.aliases ?? [])].map(normalizeName);
const itemText = (i: ParseItem) => normalizeName(`${i.aiName} | ${i.match?.name ?? ''}`);

export function scoreRecipe(
  c: RecipeCase,
  items: ParseItem[],
): { matched: Matched[]; extra: ParseItem[] } {
  const unused = [...items];
  const matched = c.expect.map((e) => {
    const w = words(e);
    const idx = unused.findIndex((i) => w.some((x) => itemText(i).includes(x)));
    const item = idx >= 0 ? (unused.splice(idx, 1)[0] ?? null) : null;
    const g = item?.quantity.grams ?? -1;
    const matchOk =
      item && e.fcdb
        ? e.fcdb.some((s) => normalizeName(item.match?.name ?? '').includes(normalizeName(s)))
        : null;
    return { expect: e, item, gramsOk: g >= e.grams[0] && g <= e.grams[1], matchOk };
  });
  const allow = (c.allow ?? []).map(normalizeName);
  const extra = unused.filter((i) => !allow.some((a) => itemText(i).includes(a)));
  return { matched, extra };
}

export async function runRecipeCase(
  db: AppDb,
  parser: FoodParser,
  c: RecipeCase,
): Promise<RecipeCaseResult> {
  const started = Date.now();
  if (!parser.parseRecipe) throw new Error('This parser cannot parse recipes');
  try {
    const r = await parser.parseRecipe({ text: c.text });
    const result = await matchRecipe(db, r.output);
    const servingsOk =
      c.servings === null
        ? !result.servingsStated
        : result.servingsStated && result.servings === c.servings;
    return {
      c,
      result,
      ...scoreRecipe(c, result.items),
      servingsOk,
      ms: Date.now() - started,
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      inputDetail: r.inputDetail ?? { uncached: r.inputTokens, cacheWrite: 0, cacheRead: 0 },
    };
  } catch (err) {
    return {
      c,
      matched: c.expect.map((e) => ({ expect: e, item: null, gramsOk: false, matchOk: null })),
      extra: [],
      servingsOk: false,
      error:
        err instanceof Error
          ? `${err.name}: ${(err as { code?: string }).code ?? err.message}`
          : String(err),
      ms: Date.now() - started,
      inputTokens: 0,
      outputTokens: 0,
      inputDetail: { uncached: 0, cacheWrite: 0, cacheRead: 0 },
    };
  }
}

const pct = (a: number, b: number) => (b === 0 ? '–' : `${Math.round((a / b) * 100)} %`);
const frac = (a: number, b: number) => `${pct(a, b)} (${a}/${b})`;

export function recipeReport(
  results: RecipeCaseResult[],
  cost: number | null,
  model: string,
): string {
  const all = results.flatMap((r) => r.matched);
  const found = all.filter((m) => m.item);
  const withMatch = found.filter((m) => m.matchOk !== null);
  const parsed = results.reduce((n, r) => n + (r.result?.items.length ?? 0), 0);
  const extra = results.reduce((n, r) => n + r.extra.length, 0);
  const ms = results.map((r) => r.ms).sort((a, b) => a - b);
  const inTok = results.reduce((n, r) => n + r.inputTokens, 0);
  const outTok = results.reduce((n, r) => n + r.outputTokens, 0);
  const lines = [
    `## Recipes (beta "recipes") – ${results.length} cases, \`${model}\``,
    '',
    'Pipeline: pasted recipe → ingredients + amounts + servings (structured outputs) → `matchRecipe` (same code as `POST /api/recipes/parse`, FCDB matching). Ranges are total amounts for the whole recipe, never nutrition values.',
    '',
    '| Metric | Result |',
    '|---|---|',
    `| Ingredients found (recall) | ${frac(found.length, all.length)} |`,
    `| Ingredients that were expected or allowed (precision) | ${frac(parsed - extra, parsed)} |`,
    `| Amount within range | ${frac(found.filter((m) => m.gramsOk).length, found.length)} |`,
    `| Correct FCDB match | ${frac(withMatch.filter((m) => m.matchOk).length, withMatch.length)} |`,
    `| Servings right (incl. "not stated") | ${frac(results.filter((r) => r.servingsOk).length, results.length)} |`,
    `| Errors | ${results.filter((r) => r.error).length} |`,
    `| Latency | median ${ms[Math.floor(ms.length / 2)] ?? 0} ms, max ${ms.at(-1) ?? 0} ms |`,
    `| Tokens | ${inTok} in / ${outTok} out |`,
    ...(cost !== null
      ? [
          `| Claude cost (list prices) | $${cost.toFixed(3)} total · $${(cost / Math.max(results.length, 1)).toFixed(4)} per recipe |`,
        ]
      : []),
    '',
    '| Case | Servings | Kcal/serving (FCDB) | Problems |',
    '|---|---|---|---|',
  ];
  const cell = (s: string) => s.replace(/\|/g, '\\|');
  for (const r of results) {
    const problems = [
      ...(r.error ? [`error ${r.error}`] : []),
      ...(!r.servingsOk
        ? [
            `servings ${r.result?.servingsStated ? r.result.servings : 'not stated'}, expected ${r.c.servings ?? 'not stated'}`,
          ]
        : []),
      ...r.matched.flatMap((m) => {
        if (!m.item) return [`missing ${m.expect.name}`];
        const p: string[] = [];
        if (!m.gramsOk) {
          p.push(
            `${m.expect.name}: ${Math.round(m.item.quantity.grams)} g not in ${m.expect.grams.join('–')} g`,
          );
        }
        if (m.matchOk === false)
          p.push(`${m.expect.name}: matched ${m.item.match?.name ?? '(ingen)'}`);
        return p;
      }),
      ...r.extra.map((i) => `extra ${i.aiName} ${Math.round(i.quantity.grams)} g`),
    ];
    const servings = r.result
      ? `${r.result.servings}${r.result.servingsStated ? '' : ' (gættet)'}`
      : '–';
    lines.push(
      `| ${r.c.id}${r.c.tests ? ` (${cell(r.c.tests)})` : ''} | ${servings} | ${r.result ? Math.round(r.result.perServing.kcal) : '–'} | ${cell(problems.join('; ') || '✓')} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}
