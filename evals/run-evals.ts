/**
 * AI evals (SPEC.md 12.3). Runs every case in cases.jsonl against the REAL Claude model through
 * the same parse + match pipeline as POST /api/log/parse, against the Neon database (FCDB).
 * Costs API calls – run manually with `npm run evals`, never in CI.
 *
 *   npm run evals                 # all cases, writes evals/results/<date>.md
 *   npm run evals -- palaeg-01    # only the given case ids (prints, writes nothing)
 *   npm run evals -- --mode=photo,photo_voice   # only those modes, writes <date>-photo.md
 *
 * Photo cases (M6) load Kristian's own pictures from pictures-and-voice/ and send them as-is
 * (all are PNG screenshots ≤ 1412 px and ≤ 1.3 MB, i.e. within what the browser would send –
 * no image library needed). photo_voice cases also send their voice clip through the REAL
 * Scribe first, exactly like multipart POST /api/log/parse.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ParseItem } from '@mundfuld/shared';
import { createDb } from '../apps/api/src/db/client.js';
import {
  AiError,
  type InputType,
  type ParseMessageInput,
  parserFromEnv,
} from '../apps/api/src/services/claude.js';
import { normalizeName } from '../apps/api/src/services/food-match.js';
import type { AppDb } from '../apps/api/src/services/food-search.js';
import { detectImageType } from '../apps/api/src/services/image.js';
import { matchParsedItems } from '../apps/api/src/services/log-parse.js';
import { type Transcriber, transcriberFromEnv } from '../apps/api/src/services/scribe.js';
import { cropPngTop } from './png-crop.js';
import { type RecipeCase, recipeReport, runRecipeCase } from './recipes.js';
import { type RefineCase, refineReport, runRefineCase } from './refine.js';

type Expect = {
  name: string;
  aliases?: string[];
  /** Realistic portion range in grams (never nutrition values). */
  grams: [number, number];
  /** Substrings of acceptable FCDB names; null = FCDB has no such food, so it must be flagged. */
  fcdb?: string[] | null;
  /** Beta "multiMeal" cases: expected days back (missing = 0, i.e. the chosen date). */
  dateOffset?: number;
  /** Beta "multiMeal" cases: expected meal; null = no meal of its own (the chosen one). */
  meal?: string | null;
};
type Case = {
  id: string;
  category: string;
  mode: InputType;
  /** Typed text; for photo_voice the reference transcript (the clip is transcribed for real). */
  text: string;
  /** photo/photo_voice: picture path relative to the repo root. */
  image?: string;
  /** Keep only the top N pixel rows (cuts a screenshot toast off). */
  cropHeight?: number;
  /** photo_voice: voice clip path relative to the repo root (sent to Scribe). */
  audio?: string;
  /** What the case tests (from the manuscript); shown in the report. */
  tests?: string;
  expect: Expect[];
  /** Extra items that are fine but not required (e.g. butter on an "ostemad"). */
  allow?: string[];
  /** Beta "multiMeal": parse with the switch on (time words → dateOffset/meal per item). */
  multiMeal?: boolean;
  /** Beta "canteen" (TODO 8.8): photo with the "Kantine/buffet" toggle on (lunch). */
  canteen?: boolean;
  /** Local time sent to Claude (default 2026-11-26T12:40, photos 18:30). */
  localTime?: string;
};

type ItemResult = {
  expect: Expect;
  item: ParseItem | null;
  gramsOk: boolean;
  matchOk: boolean | null;
  /** multiMeal cases: day and meal as expected. */
  whenOk: boolean | null;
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
  /** inputTokens split for billing (uncached / cache write / cache read). */
  inputDetail: { uncached: number; cacheWrite: number; cacheRead: number };
  /** photo_voice: what Scribe heard. */
  heard?: string;
  scribeSeconds?: number;
  /** AI items with confidence 'high' (photo amounts should be at most 'medium'). */
  high: number;
};

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const fromRoot = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const allCases = readFileSync(here('./cases.jsonl'), 'utf8')
  .split('\n')
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l) as Case | RefineCase | RecipeCase);
const cases = allCases.filter((c): c is Case => c.mode !== 'refine' && c.mode !== 'recipe');
/** Beta "refine" cases (evals/refine.ts). */
const refineCases = allCases.filter((c): c is RefineCase => c.mode === 'refine');
/** Beta "recipes" cases (evals/recipes.ts). */
const recipeCases = allCases.filter((c): c is RecipeCase => c.mode === 'recipe');

const args = process.argv.slice(2);
const modeArg = args.find((a) => a.startsWith('--mode='));
const modes = modeArg ? modeArg.slice('--mode='.length).split(',') : null;
const only = args.filter((a) => !a.startsWith('--'));
const pick = (c: { id: string; mode: string }) =>
  (!only.length || only.includes(c.id)) && (!modes || modes.includes(c.mode));
const selected = cases.filter(pick);
const selectedRefine = refineCases.filter(pick);
const selectedRecipes = recipeCases.filter(pick);
const isPhoto = (m: InputType) => m === 'photo' || m === 'photo_voice';

function loadImage(c: Case): NonNullable<ParseMessageInput['image']> {
  if (!c.image) throw new Error(`${c.id}: photo case without image`);
  let buf: Buffer = readFileSync(fromRoot(c.image));
  if (c.cropHeight) buf = cropPngTop(buf, c.cropHeight);
  const mediaType = detectImageType(buf);
  if (!mediaType) throw new Error(`${c.id}: not a JPEG/PNG/WebP`);
  return { mediaType, base64: buf.toString('base64') };
}

function words(e: { name: string; aliases?: string[] }): string[] {
  return [e.name, ...(e.aliases ?? [])].map(normalizeName);
}

function itemText(i: ParseItem): string {
  return normalizeName(`${i.aiName} | ${i.match?.name ?? ''}`);
}

function score(c: Case, items: ParseItem[]): { matched: ItemResult[]; extra: ParseItem[] } {
  const unused = [...items];
  const matched = c.expect.map((e) => {
    // Prefer an item that has the word as a whole word ("te" → "te, drikkeklar"), then fall back
    // to a substring ("mælk" → "letmælk"). Substring-only matched "te" to "smør, saltet".
    const whole = (i: ParseItem, w: string) =>
      itemText(i)
        .split(/[^\p{L}\p{N}]+/u)
        .includes(w);
    let idx = unused.findIndex((i) => words(e).some((w) => whole(i, w)));
    if (idx < 0) idx = unused.findIndex((i) => words(e).some((w) => itemText(i).includes(w)));
    const item = idx >= 0 ? (unused.splice(idx, 1)[0] ?? null) : null;
    const gramsOk =
      !!item && item.quantity.grams >= e.grams[0] && item.quantity.grams <= e.grams[1];
    let matchOk: boolean | null = null;
    if (item && e.fcdb === null) matchOk = item.needsReview || item.match === null;
    else if (item && e.fcdb) {
      const name = normalizeName(item.match?.name ?? '');
      matchOk = e.fcdb.some((s) => name.includes(normalizeName(s)));
    }
    const whenOk =
      c.multiMeal && item
        ? (item.dateOffset ?? 0) === (e.dateOffset ?? 0) &&
          (e.meal === undefined || (item.meal ?? null) === e.meal)
        : null;
    return { expect: e, item, gramsOk, matchOk, whenOk };
  });
  const allowed = (c.allow ?? []).map(normalizeName);
  const extra = unused.filter((i) => !allowed.some((a) => itemText(i).includes(a)));
  return { matched, extra };
}

function usageOf(err: unknown): { inputTokens: number; outputTokens: number } {
  return err instanceof AiError ? err.usage : { inputTokens: 0, outputTokens: 0 };
}

async function runCase(
  db: AppDb,
  parser: ReturnType<typeof parserFromEnv>,
  transcriber: () => Transcriber,
  c: Case,
) {
  const started = Date.now();
  let heard: { text: string; seconds: number | null } | undefined;
  try {
    const image = isPhoto(c.mode) ? loadImage(c) : undefined;
    if (c.audio) {
      const r = await transcriber().transcribe({
        buffer: readFileSync(fromRoot(c.audio)),
        mimeType: 'audio/mp4',
        filename: 'optagelse.m4a',
      });
      heard = { text: r.text, seconds: r.seconds };
    }
    const r = await parser.parse({
      type: c.mode,
      text: heard?.text ?? c.text,
      ...(image ? { image } : {}),
      // Photo cases are dinner plates; text cases were written for lunch.
      localTime: c.localTime ?? (isPhoto(c.mode) ? '2026-11-26T18:30' : '2026-11-26T12:40'),
      meal: isPhoto(c.mode) && !c.canteen ? 'dinner' : 'lunch',
      mealChosenByUser: false,
      ...(c.multiMeal ? { multiMeal: true } : {}),
      ...(c.canteen ? { canteen: true } : {}),
    });
    // Skipped items (grams outside 1–2000) count as missing.
    const { items } = await matchParsedItems(db, r.output, { multiMeal: c.multiMeal === true });
    return {
      c,
      items,
      note: r.output.note ?? undefined,
      ...score(c, items),
      ms: Date.now() - started,
      // Includes cached system-prompt tokens (inputTokensOf in services/claude.ts).
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      inputDetail: r.inputDetail ?? { uncached: r.inputTokens, cacheWrite: 0, cacheRead: 0 },
      ...(heard ? { heard: heard.text, scribeSeconds: heard.seconds ?? undefined } : {}),
      high: r.output.items.filter((i) => i.confidence === 'high').length,
    } satisfies CaseResult;
  } catch (err) {
    return {
      c,
      items: [],
      matched: c.expect.map((e) => ({
        expect: e,
        item: null,
        gramsOk: false,
        matchOk: null,
        whenOk: null,
      })),
      extra: [],
      error:
        err instanceof Error
          ? `${err.name}: ${(err as { code?: string }).code ?? err.message}`
          : String(err),
      ms: Date.now() - started,
      // Failed calls still cost tokens; AiError only carries the sums, counted here as uncached.
      inputTokens: usageOf(err).inputTokens,
      outputTokens: usageOf(err).outputTokens,
      inputDetail: { uncached: usageOf(err).inputTokens, cacheWrite: 0, cacheRead: 0 },
      ...(heard ? { heard: heard.text } : {}),
      high: 0,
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

/**
 * USD per million tokens (Anthropic list prices, checked 2026-11-27). Cache writes (5 min TTL)
 * cost 1.25 × input, cache reads 0.05 ×. Unknown model → no cost line.
 */
const PRICES: Record<
  string,
  { input: number; cacheWrite: number; cacheRead: number; output: number }
> = {
  'claude-sonnet-5-5': { input: 2, cacheWrite: 2.5, cacheRead: 0.1, output: 10 },
};

type Billed = {
  outputTokens: number;
  inputDetail: { uncached: number; cacheWrite: number; cacheRead: number };
};

function costUsd(results: Billed[], model: string): number | null {
  const p = PRICES[model];
  if (!p) return null;
  const sum = (f: (r: Billed) => number) => results.reduce((n, r) => n + f(r), 0);
  return (
    (sum((r) => r.inputDetail.uncached) * p.input +
      sum((r) => r.inputDetail.cacheWrite) * p.cacheWrite +
      sum((r) => r.inputDetail.cacheRead) * p.cacheRead +
      sum((r) => r.outputTokens) * p.output) /
    1_000_000
  );
}

/** Today's date on this machine (YYYY-MM-DD) – a run just after midnight must not overwrite yesterday's file. */
const localDate = () => new Date().toLocaleDateString('sv-SE');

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
    when: [
      found.filter((m) => m.whenOk === true).length,
      found.filter((m) => m.whenOk !== null).length,
    ] as const,
  };
}

function report(results: CaseResult[], model: string): string {
  const s = summarize(results);
  const ms = results.map((r) => r.ms).sort((a, b) => a - b);
  const inTok = results.reduce((n, r) => n + r.inputTokens, 0);
  const outTok = results.reduce((n, r) => n + r.outputTokens, 0);
  const lines: string[] = [];
  lines.push(`# AI-evals ${localDate()}`, '');
  const usedModes = [...new Set(results.map((r) => r.c.mode))];
  lines.push(
    `Model: \`${model}\` · ${s.cases} cases (mode: ${usedModes.join(', ')}) · pipeline: ${usedModes.includes('photo_voice') ? 'Scribe → ' : ''}parse → Zod → FCDB matching (same code as \`POST /api/log/parse\`).`,
    '',
  );
  lines.push('| Metric | Result |', '|---|---|');
  lines.push(`| Items found (recall) | ${pct(...s.recall)} (${s.recall.join('/')}) |`);
  lines.push(`| Correct items (precision) | ${pct(...s.precision)} (${s.precision.join('/')}) |`);
  lines.push(`| Grams within range | ${pct(...s.grams)} (${s.grams.join('/')}) |`);
  lines.push(`| Correct FCDB match | ${pct(...s.match)} (${s.match.join('/')}) |`);
  lines.push(`| Non-food → no items | ${pct(...s.noFood)} (${s.noFood.join('/')}) |`);
  lines.push(`| Items marked "Er det rigtigt?" | ${pct(...s.review)} (${s.review.join('/')}) |`);
  if (s.when[1])
    lines.push(`| Day/meal right (beta multiMeal) | ${pct(...s.when)} (${s.when.join('/')}) |`);
  lines.push(`| Errors | ${s.errors} |`);
  lines.push(
    `| Latency (Claude + matching) | median ${ms[Math.floor(ms.length / 2)] ?? 0} ms, max ${ms.at(-1) ?? 0} ms |`,
  );
  const cacheW = results.reduce((n, r) => n + r.inputDetail.cacheWrite, 0);
  const cacheR = results.reduce((n, r) => n + r.inputDetail.cacheRead, 0);
  lines.push(
    `| Tokens | ${inTok} in (incl. ${cacheW} cache write + ${cacheR} cache read) / ${outTok} out |`,
  );
  const cost = costUsd(results, model);
  if (cost !== null) {
    lines.push(
      `| Claude cost (list prices) | $${cost.toFixed(3)} total · $${(cost / Math.max(results.length, 1)).toFixed(4)} per case |`,
    );
  }
  const scribe = results.reduce((n, r) => n + (r.scribeSeconds ?? 0), 0);
  if (scribe) lines.push(`| Scribe | ${scribe.toFixed(1)} s audio |`);
  const photoItems = results
    .filter((r) => isPhoto(r.c.mode))
    .reduce((n, r) => n + r.items.length, 0);
  const photoHigh = results.filter((r) => isPhoto(r.c.mode)).reduce((n, r) => n + r.high, 0);
  if (photoItems) {
    lines.push(`| Photo items with confidence "high" | ${photoHigh} of ${photoItems} |`);
  }
  lines.push('');

  if (usedModes.length > 1) {
    lines.push(
      '## Per mode',
      '',
      '| Mode | Cases | Recall | Precision | Grams | FCDB match |',
      '|---|---|---|---|---|---|',
    );
    for (const mode of usedModes) {
      const t = summarize(results.filter((r) => r.c.mode === mode));
      lines.push(
        `| ${mode} | ${t.cases} | ${pct(...t.recall)} (${t.recall.join('/')}) | ${pct(...t.precision)} (${t.precision.join('/')}) | ${pct(...t.grams)} (${t.grams.join('/')}) | ${pct(...t.match)} (${t.match.join('/')}) |`,
      );
    }
    lines.push('');
  }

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
          `${i.aiName} → ${i.match?.name ?? '(ingen)'} ${g(i.quantity.grams)}${i.needsReview ? ' ⚠' : ''}${i.dateOffset || i.meal ? ` [${i.dateOffset ?? 0}/${i.meal ?? '–'}]` : ''}`,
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
        if (m.whenOk === false) {
          p.push(
            `${m.expect.name}: day ${m.item.dateOffset ?? 0}/${m.item.meal ?? '–'}, expected ${m.expect.dateOffset ?? 0}/${m.expect.meal ?? '–'}`,
          );
        }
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
    const input = [
      r.c.image ? `🖼 ${r.c.image.split('/').pop()?.replace('Skærmbillede 2026-11-26 ', '')}` : '',
      r.c.mode === 'photo' ? '' : `“${r.heard ?? r.c.text}”`,
      r.c.tests ? `(${r.c.tests})` : '',
    ]
      .filter(Boolean)
      .join(' ');
    lines.push(
      `| ${r.c.id} | ${cell(input)} | ${cell(got || '(tom)')} | ${cell(problems.join('; ') || '✓')} |`,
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
console.log(
  `Running ${selected.length + selectedRefine.length + selectedRecipes.length} cases against ${parser.model}…`,
);
// Created on first use, so text-only runs don't need ELEVENLABS_API_KEY.
let scribe: Transcriber | undefined;
const transcriber = () => (scribe ??= transcriberFromEnv());
const results = await pool(selected, 4, (c) => runCase(db, parser, transcriber, c));
const refineResults = await pool(selectedRefine, 4, (c) => runRefineCase(db, parser, c));
const recipeResults = await pool(selectedRecipes, 4, (c) => runRecipeCase(db, parser, c));
const md = [
  ...(results.length ? [report(results, parser.model)] : [`# AI-evals ${localDate()}`, '']),
  ...(refineResults.length
    ? [refineReport(refineResults, costUsd(refineResults, parser.model), parser.model)]
    : []),
  ...(recipeResults.length
    ? [recipeReport(recipeResults, costUsd(recipeResults, parser.model), parser.model)]
    : []),
].join('\n');
if (only.length) console.log(md);
else {
  // Photo-only runs get their own file so they don't overwrite the text results of the day.
  // A text-only run is the day's main result file, same as a run without --mode.
  const suffix = modes?.every((m) => isPhoto(m as InputType))
    ? '-photo'
    : modes && !(modes.length === 1 && modes[0] === 'text')
      ? `-${modes.join('-')}`
      : '';
  const file = here(`./results/${localDate()}${suffix}.md`);
  mkdirSync(here('./results/'), { recursive: true });
  writeFileSync(file, md);
  console.log(md.split('\n## Per category')[0]);
  console.log(`Saved ${file}`);
}
