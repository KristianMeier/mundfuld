/**
 * AI evals (SPEC.md 12.3). Runs every case in cases.jsonl against the REAL Claude model through
 * the same parse + match pipeline as POST /api/log/parse, against the Neon database (FCDB).
 * Costs API calls – run manually with `npm run evals`, never in CI.
 *
 *   npm run evals                 # all cases, writes evals/results/<date>.md
 *   npm run evals -- palaeg-01    # only the given case ids (prints, writes nothing)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ParseItem } from '@mundfuld/shared';
import { createDb } from '../apps/api/src/db/client.js';
import { type InputType, parserFromEnv } from '../apps/api/src/services/claude.js';
import { normalizeName } from '../apps/api/src/services/food-match.js';
import type { AppDb } from '../apps/api/src/services/food-search.js';
import { matchParsedItems } from '../apps/api/src/services/log-parse.js';

type Expect = {
  name: string;
  aliases?: string[];
  /** Realistic portion range in grams (never nutrition values). */
  grams: [number, number];
  /** Substrings of acceptable FCDB names; null = FCDB has no such food, so it must be flagged. */
  fcdb?: string[] | null;
};
type Case = {
  id: string;
  category: string;
  mode: InputType;
  text: string;
  expect: Expect[];
  /** Extra items that are fine but not required (e.g. butter on an "ostemad"). */
  allow?: string[];
};

type ItemResult = {
  expect: Expect;
  item: ParseItem | null;
  gramsOk: boolean;
  matchOk: boolean | null;
};
type CaseResult = {
  c: Case;
  items: ParseItem[];
  note?: string;
  matched: ItemResult[];
  extra: ParseItem[];
  error?: string;
  ms: number;
  inputTokens: number;
  outputTokens: number;
};

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const cases: Case[] = readFileSync(here('./cases.jsonl'), 'utf8')
  .split('\n')
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l) as Case);

const only = process.argv.slice(2);
const selected = only.length ? cases.filter((c) => only.includes(c.id)) : cases;

function words(e: { name: string; aliases?: string[] }): string[] {
  return [e.name, ...(e.aliases ?? [])].map(normalizeName);
}

function itemText(i: ParseItem): string {
  return normalizeName(`${i.aiName} | ${i.match?.name ?? ''}`);
}

function score(c: Case, items: ParseItem[]): { matched: ItemResult[]; extra: ParseItem[] } {
  const unused = [...items];
  const matched = c.expect.map((e) => {
    const idx = unused.findIndex((i) => words(e).some((w) => itemText(i).includes(w)));
    const item = idx >= 0 ? (unused.splice(idx, 1)[0] ?? null) : null;
    const gramsOk =
      !!item && item.quantity.grams >= e.grams[0] && item.quantity.grams <= e.grams[1];
    let matchOk: boolean | null = null;
    if (item && e.fcdb === null) matchOk = item.needsReview || item.match === null;
    else if (item && e.fcdb) {
      const name = normalizeName(item.match?.name ?? '');
      matchOk = e.fcdb.some((s) => name.includes(normalizeName(s)));
    }
    return { expect: e, item, gramsOk, matchOk };
  });
  const allowed = (c.allow ?? []).map(normalizeName);
  const extra = unused.filter((i) => !allowed.some((a) => itemText(i).includes(a)));
  return { matched, extra };
}

async function runCase(db: AppDb, parser: ReturnType<typeof parserFromEnv>, c: Case) {
  const started = Date.now();
  try {
    const r = await parser.parse({
      type: c.mode,
      text: c.text,
      localTime: '2026-11-26T12:40',
      meal: 'lunch',
      mealChosenByUser: false,
    });
    // Skipped items (grams outside 1–2000) count as missing.
    const { items } = await matchParsedItems(db, r.output);
    return {
      c,
      items,
      note: r.output.note ?? undefined,
      ...score(c, items),
      ms: Date.now() - started,
      // Includes cached system-prompt tokens (inputTokensOf in services/claude.ts).
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
    } satisfies CaseResult;
  } catch (err) {
    return {
      c,
      items: [],
      matched: c.expect.map((e) => ({ expect: e, item: null, gramsOk: false, matchOk: null })),
      extra: [],
      error:
        err instanceof Error
          ? `${err.name}: ${(err as { code?: string }).code ?? err.message}`
          : String(err),
      ms: Date.now() - started,
      inputTokens: 0,
      outputTokens: 0,
    } satisfies CaseResult;
  }
}

async function pool<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i] as T);
      }
    }),
  );
  return out;
}

const pct = (a: number, b: number) => (b === 0 ? '–' : `${Math.round((a / b) * 100)} %`);
const g = (n: number) => `${Math.round(n)} g`;

function summarize(results: CaseResult[]) {
  const all = results.flatMap((r) => r.matched);
  const found = all.filter((m) => m.item);
  const withMatch = found.filter((m) => m.matchOk !== null);
  const parsed = results.reduce((n, r) => n + r.items.length, 0);
  const extra = results.reduce((n, r) => n + r.extra.length, 0);
  const noFood = results.filter((r) => r.c.expect.length === 0);
  return {
    cases: results.length,
    errors: results.filter((r) => r.error).length,
    recall: [found.length, all.length] as const,
    precision: [parsed - extra, parsed] as const,
    grams: [found.filter((m) => m.gramsOk).length, found.length] as const,
    match: [withMatch.filter((m) => m.matchOk).length, withMatch.length] as const,
    noFood: [noFood.filter((r) => r.items.length === 0 && !r.error).length, noFood.length] as const,
    review: [results.flatMap((r) => r.items).filter((i) => i.needsReview).length, parsed] as const,
  };
}

function report(results: CaseResult[], model: string): string {
  const s = summarize(results);
  const ms = results.map((r) => r.ms).sort((a, b) => a - b);
  const inTok = results.reduce((n, r) => n + r.inputTokens, 0);
  const outTok = results.reduce((n, r) => n + r.outputTokens, 0);
  const lines: string[] = [];
  lines.push(`# AI-evals ${new Date().toISOString().slice(0, 10)}`, '');
  lines.push(
    `Model: \`${model}\` · ${s.cases} cases (mode: text) · pipeline: parse → Zod → FCDB matching (same code as \`POST /api/log/parse\`).`,
    '',
  );
  lines.push('| Metric | Result |', '|---|---|');
  lines.push(`| Items found (recall) | ${pct(...s.recall)} (${s.recall.join('/')}) |`);
  lines.push(`| Correct items (precision) | ${pct(...s.precision)} (${s.precision.join('/')}) |`);
  lines.push(`| Grams within range | ${pct(...s.grams)} (${s.grams.join('/')}) |`);
  lines.push(`| Correct FCDB match | ${pct(...s.match)} (${s.match.join('/')}) |`);
  lines.push(`| Non-food → no items | ${pct(...s.noFood)} (${s.noFood.join('/')}) |`);
  lines.push(`| Items marked "Er det rigtigt?" | ${pct(...s.review)} (${s.review.join('/')}) |`);
  lines.push(`| Errors | ${s.errors} |`);
  lines.push(
    `| Latency (Claude + matching) | median ${ms[Math.floor(ms.length / 2)] ?? 0} ms, max ${ms.at(-1) ?? 0} ms |`,
  );
  lines.push(`| Tokens | ${inTok} in (incl. cached prompt) / ${outTok} out |`, '');

  lines.push(
    '## Per category',
    '',
    '| Category | Recall | Precision | Grams | FCDB match |',
    '|---|---|---|---|---|',
  );
  for (const cat of [...new Set(results.map((r) => r.c.category))]) {
    const t = summarize(results.filter((r) => r.c.category === cat));
    lines.push(
      `| ${cat} | ${pct(...t.recall)} | ${pct(...t.precision)} | ${pct(...t.grams)} | ${pct(...t.match)} |`,
    );
  }

  lines.push('', '## Cases', '', '| Case | Input | Result | Problems |', '|---|---|---|---|');
  for (const r of results) {
    const got = r.items
      .map(
        (i) =>
          `${i.aiName} → ${i.match?.name ?? '(ingen)'} ${g(i.quantity.grams)}${i.needsReview ? ' ⚠' : ''}`,
      )
      .join('; ');
    const problems = [
      ...(r.error ? [`error ${r.error}`] : []),
      ...r.matched.flatMap((m) => {
        if (!m.item) return [`missing ${m.expect.name}`];
        const p: string[] = [];
        if (!m.gramsOk)
          p.push(
            `${m.expect.name} ${g(m.item.quantity.grams)} not in ${m.expect.grams.join('–')} g`,
          );
        if (m.matchOk === false)
          p.push(
            m.expect.fcdb === null
              ? `${m.expect.name}: confident match ${m.item.match?.name} (FCDB has none)`
              : `${m.expect.name}: matched ${m.item.match?.name ?? '(ingen)'}`,
          );
        return p;
      }),
      ...r.extra.map((i) => `extra ${i.aiName}`),
    ];
    const cell = (s: string) => s.replace(/\|/g, '\\|');
    lines.push(
      `| ${r.c.id} | ${cell(r.c.text)} | ${cell(got || '(tom)')} | ${cell(problems.join('; ') || '✓')} |`,
    );
  }
  lines.push(
    '',
    '⚠ = needsReview ("Er det rigtigt?") · ranges in `evals/cases.jsonl` are portion estimates, never nutrition values.',
    '',
  );
  return lines.join('\n');
}

if (process.env['MOCK_AI'] === 'true') throw new Error('Evals need the real model: unset MOCK_AI');
const parser = parserFromEnv();
const db = createDb() as unknown as AppDb;
console.log(`Running ${selected.length} cases against ${parser.model}…`);
const results = await pool(selected, 4, (c) => runCase(db, parser, c));
const md = report(results, parser.model);
if (only.length) console.log(md);
else {
  const file = here(`./results/${new Date().toISOString().slice(0, 10)}.md`);
  mkdirSync(here('./results/'), { recursive: true });
  writeFileSync(file, md);
  console.log(md.split('\n## Per category')[0]);
  console.log(`Saved ${file}`);
}
