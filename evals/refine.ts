/**
 * Beta "refine" evals (TODO 8.2): a review list + a correction → the REAL model's edit list,
 * through the same code as POST /api/log/refine (applyRefineEdits + FCDB matching). Cases in
 * cases.jsonl with mode "refine". Costs API calls – run manually, only the ids you need.
 */
import { eq } from 'drizzle-orm';
import type { RefineChange, RefineCurrentItem } from '@mundfuld/shared';
import { foods } from '../apps/api/src/db/schema.js';
import type { FoodParser } from '../apps/api/src/services/claude.js';
import { normalizeName } from '../apps/api/src/services/food-match.js';
import type { AppDb } from '../apps/api/src/services/food-search.js';
import { applyRefineEdits } from '../apps/api/src/services/log-refine.js';

export type ExpectEdit = {
  op: RefineChange['op'];
  /** Row the edit must touch (update/replace/remove). */
  index?: number;
  /** replace/add: a word of the new item's AI name or FCDB match. */
  name?: string;
  aliases?: string[];
  /** The new amount must be in this range (never nutrition values). */
  grams?: [number, number];
  /** replace/add: substrings of acceptable FCDB names. */
  fcdb?: string[];
};

export type RefineCase = {
  id: string;
  category: string;
  mode: 'refine';
  /** The current review list (FCDB names are resolved to their food ids). */
  items: { name: string; grams: number; unit?: string; unitCount?: number }[];
  /** The correction. */
  text: string;
  tests?: string;
  /** Expected edits; [] = nothing should change. */
  expectEdits: ExpectEdit[];
};

type EditResult = {
  expect: ExpectEdit;
  change: RefineChange | null;
  gramsOk: boolean | null;
  matchOk: boolean | null;
};

export type RefineCaseResult = {
  c: RefineCase;
  changes: RefineChange[];
  matched: EditResult[];
  extra: RefineChange[];
  note?: string;
  error?: string;
  ms: number;
  inputTokens: number;
  outputTokens: number;
  inputDetail: { uncached: number; cacheWrite: number; cacheRead: number };
};

function changeText(c: RefineChange): string {
  if (c.op === 'add_item' || c.op === 'replace_item') {
    return normalizeName(`${c.item.aiName} | ${c.item.match?.name ?? ''}`);
  }
  return '';
}

function changeGrams(c: RefineChange): number | null {
  if (c.op === 'update_quantity') return c.quantity.grams;
  if (c.op === 'add_item' || c.op === 'replace_item') return c.item.quantity.grams;
  return null;
}

export function scoreRefine(
  c: RefineCase,
  changes: RefineChange[],
): { matched: EditResult[]; extra: RefineChange[] } {
  const unused = [...changes];
  const matched = c.expectEdits.map((e) => {
    const words = e.name ? [e.name, ...(e.aliases ?? [])].map(normalizeName) : [];
    const idx = unused.findIndex(
      (ch) =>
        ch.op === e.op &&
        (e.index === undefined || ('index' in ch && ch.index === e.index)) &&
        (!words.length || words.some((w) => changeText(ch).includes(w))),
    );
    const change = idx >= 0 ? (unused.splice(idx, 1)[0] ?? null) : null;
    const grams = change ? changeGrams(change) : null;
    const gramsOk = e.grams ? grams !== null && grams >= e.grams[0] && grams <= e.grams[1] : null;
    let matchOk: boolean | null = null;
    if (change && e.fcdb && (change.op === 'add_item' || change.op === 'replace_item')) {
      const name = normalizeName(change.item.match?.name ?? '');
      matchOk = e.fcdb.some((s) => name.includes(normalizeName(s)));
    }
    return { expect: e, change, gramsOk: change ? gramsOk : e.grams ? false : null, matchOk };
  });
  return { matched, extra: unused };
}

async function resolveItems(db: AppDb, c: RefineCase): Promise<RefineCurrentItem[]> {
  return Promise.all(
    c.items.map(async (i) => {
      const [row] = await db.select({ id: foods.id }).from(foods).where(eq(foods.nameDa, i.name));
      return {
        name: i.name,
        grams: i.grams,
        unit: i.unit ?? null,
        unitCount: i.unitCount ?? null,
        foodId: row?.id ?? null,
      };
    }),
  );
}

export async function runRefineCase(
  db: AppDb,
  parser: FoodParser,
  c: RefineCase,
): Promise<RefineCaseResult> {
  const started = Date.now();
  if (!parser.refine) throw new Error('This parser cannot refine');
  try {
    const items = await resolveItems(db, c);
    const r = await parser.refine({
      items,
      correction: c.text,
      type: 'text',
      localTime: '2026-11-26T12:40',
      meal: 'lunch',
      mealChosenByUser: false,
    });
    const { changes } = await applyRefineEdits(db, items, r.output.edits);
    return {
      c,
      changes,
      ...scoreRefine(c, changes),
      note: r.output.note ?? undefined,
      ms: Date.now() - started,
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      inputDetail: r.inputDetail ?? { uncached: r.inputTokens, cacheWrite: 0, cacheRead: 0 },
    };
  } catch (err) {
    return {
      c,
      changes: [],
      matched: c.expectEdits.map((e) => ({
        expect: e,
        change: null,
        gramsOk: null,
        matchOk: null,
      })),
      extra: [],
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

function describe(c: RefineChange): string {
  if (c.op === 'remove_item') return `remove [${c.index}]`;
  if (c.op === 'update_quantity') return `update [${c.index}] → ${Math.round(c.quantity.grams)} g`;
  const name = `${c.item.aiName} → ${c.item.match?.name ?? '(ingen)'} ${Math.round(c.item.quantity.grams)} g`;
  return c.op === 'add_item' ? `add ${name}` : `replace [${c.index}] ${name}`;
}

export function refineReport(
  results: RefineCaseResult[],
  cost: number | null,
  model: string,
): string {
  const all = results.flatMap((r) => r.matched);
  const found = all.filter((m) => m.change);
  const withGrams = found.filter((m) => m.gramsOk !== null);
  const withMatch = found.filter((m) => m.matchOk !== null);
  const total = results.reduce((n, r) => n + r.changes.length, 0);
  const extra = results.reduce((n, r) => n + r.extra.length, 0);
  const none = results.filter((r) => r.c.expectEdits.length === 0);
  const exact = results.filter(
    (r) =>
      !r.error &&
      r.extra.length === 0 &&
      r.matched.every((m) => m.change && m.gramsOk !== false && m.matchOk !== false),
  );
  const ms = results.map((r) => r.ms).sort((a, b) => a - b);
  const inTok = results.reduce((n, r) => n + r.inputTokens, 0);
  const outTok = results.reduce((n, r) => n + r.outputTokens, 0);
  const lines = [
    `## Refine (beta "refine") – ${results.length} cases, \`${model}\``,
    '',
    'Pipeline: current list + correction → edit list (structured outputs) → `applyRefineEdits` (same code as `POST /api/log/refine`, FCDB matching for replace/add).',
    '',
    '| Metric | Result |',
    '|---|---|',
    `| Expected edits found | ${pct(found.length, all.length)} (${found.length}/${all.length}) |`,
    `| Edits that were expected (precision) | ${pct(total - extra, total)} (${total - extra}/${total}) |`,
    `| New amount within range | ${pct(withGrams.filter((m) => m.gramsOk).length, withGrams.length)} (${withGrams.filter((m) => m.gramsOk).length}/${withGrams.length}) |`,
    `| Correct FCDB match (replace/add) | ${pct(withMatch.filter((m) => m.matchOk).length, withMatch.length)} (${withMatch.filter((m) => m.matchOk).length}/${withMatch.length}) |`,
    `| Off-topic → no edits | ${pct(none.filter((r) => r.changes.length === 0 && !r.error).length, none.length)} (${none.filter((r) => r.changes.length === 0 && !r.error).length}/${none.length}) |`,
    `| Cases fully right | ${pct(exact.length, results.length)} (${exact.length}/${results.length}) |`,
    `| Errors | ${results.filter((r) => r.error).length} |`,
    `| Latency | median ${ms[Math.floor(ms.length / 2)] ?? 0} ms, max ${ms.at(-1) ?? 0} ms |`,
    `| Tokens | ${inTok} in / ${outTok} out |`,
    ...(cost !== null
      ? [
          `| Claude cost (list prices) | $${cost.toFixed(3)} total · $${(cost / Math.max(results.length, 1)).toFixed(4)} per case |`,
        ]
      : []),
    '',
    '| Case | Correction | Result | Problems |',
    '|---|---|---|---|',
  ];
  const cell = (s: string) => s.replace(/\|/g, '\\|');
  for (const r of results) {
    const problems = [
      ...(r.error ? [`error ${r.error}`] : []),
      ...r.matched.flatMap((m) => {
        const what = `${m.expect.op}${m.expect.index !== undefined ? ` [${m.expect.index}]` : ''}${m.expect.name ? ` ${m.expect.name}` : ''}`;
        if (!m.change) return [`missing ${what}`];
        const p: string[] = [];
        if (m.gramsOk === false)
          p.push(
            `${what}: ${Math.round(changeGrams(m.change) ?? 0)} g not in ${m.expect.grams?.join('–')} g`,
          );
        if (m.matchOk === false && (m.change.op === 'add_item' || m.change.op === 'replace_item')) {
          p.push(`${what}: matched ${m.change.item.match?.name ?? '(ingen)'}`);
        }
        return p;
      }),
      ...r.extra.map((c) => `extra ${describe(c)}`),
    ];
    lines.push(
      `| ${r.c.id} | ${cell(`“${r.c.text}”${r.c.tests ? ` (${r.c.tests})` : ''}`)} | ${cell(r.changes.map(describe).join('; ') || '(ingen ændringer)')}${r.note ? ` · note: ${cell(r.note)}` : ''} | ${cell(problems.join('; ') || '✓')} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}
