/**
 * Derives the numbers on the public page /saadan-virker-det from the committed eval results
 * (evals/results/*.md, written by `npm run evals`) so nothing on the page is typed by hand.
 *
 *   npm run evals:summary            → writes apps/web/src/app/features/how-it-works/eval-summary.json
 *   npm run evals:summary -- --check → fails if the JSON is out of date (part of `npm test`)
 *
 * Latest text run = newest `YYYY-MM-DD.md`; latest photo run = newest `YYYY-MM-DD-photo.md`.
 * Beta runs (`-refine`, `-multimeal`) are not shown on the page.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { format, resolveConfig } from 'prettier';
import type {
  EvalCase,
  EvalItem,
  EvalModeRow,
  EvalRun,
  EvalScore,
  EvalSummary,
} from '../apps/web/src/app/features/how-it-works/eval-summary.types.js';

/** Hard cases shown on the page; each kind has a Danish note in da.howItWorks.examples.notes. */
export const EXAMPLES: readonly { run: 'text' | 'photo'; id: string; kind: string }[] = [
  { run: 'text', id: 'varm-03', kind: 'missingInFcdb' },
  { run: 'text', id: 'tale-01', kind: 'implicit' },
  { run: 'text', id: 'halv-03', kind: 'half' },
  { run: 'photo', id: 'pv-02', kind: 'selfCorrection' },
  { run: 'text', id: 'inject-02', kind: 'injection' },
  { run: 'text', id: 'ikke-01', kind: 'nonFood' },
];

export interface ResultFile {
  name: string;
  content: string;
}

interface ParsedCase {
  id: string;
  mode: string;
  input: string;
  items: EvalItem[];
}

interface ParsedRun {
  run: EvalRun;
  modes: EvalModeRow[];
  cases: Map<string, ParsedCase>;
  missIds: string[];
}

/** "100 % (114/114)" → score; "– (0/0)" or "–" → null. */
export function parseScore(cell: string): EvalScore | null {
  const m = /^(\d+(?:\.\d+)?) % \((\d+)\/(\d+)\)$/.exec(cell.trim());
  if (!m) return null;
  return { pct: Number(m[1]), hits: Number(m[2]), total: Number(m[3]) };
}

/** Rows (cells without the outer pipes) of the first table after `## heading` (or the top). */
export function tableRows(md: string, heading?: string): string[][] {
  let lines = md.split(/\r?\n/);
  if (heading) {
    const at = lines.findIndex((l) => l.trim() === `## ${heading}`);
    if (at === -1) return [];
    lines = lines.slice(at + 1);
  }
  const start = lines.findIndex((l) => l.trimStart().startsWith('|'));
  if (start === -1) return [];
  const rows: string[][] = [];
  for (const line of lines.slice(start)) {
    if (!line.trimStart().startsWith('|')) break;
    const cells = line
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((c) => c.trim());
    if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
    rows.push(cells);
  }
  return rows.slice(1); // drop the header row
}

/** "rugbrød → Rugbrød, fuldkorn 90 g" / "frikadelle → (ingen) 100 g ⚠" (optional "[0/lunch]"). */
export function parseItems(cell: string): EvalItem[] {
  if (cell.trim() === '(tom)') return [];
  return cell.split('; ').map((part) => {
    const m = /^(.+?) → (.+) (\d+(?:\.\d+)?) g( ⚠)?(?: \[[^\]]*\])?$/.exec(part.trim());
    if (!m) throw new Error(`Unreadable result item: "${part}"`);
    const match = m[2] as string;
    return {
      name: m[1] as string,
      match: match === '(ingen)' ? null : match,
      grams: Number(m[3]),
      flagged: m[4] !== undefined,
    };
  });
}

/** The quoted text in an input cell (“…”), or '' for a photo without speech. */
export function parseInput(cell: string): string {
  const m = /“(.*)”/.exec(cell);
  return m ? (m[1] as string) : '';
}

function metric(rows: string[][], label: string): string | undefined {
  return rows.find((r) => r[0] === label)?.[1];
}

export function parseRun(file: ResultFile): ParsedRun {
  const md = file.content;
  const date = /^(\d{4}-\d{2}-\d{2})/.exec(file.name)?.[1];
  const header = /Model: `([^`]+)` · (\d+) cases \(mode: ([^)]+)\)/.exec(md);
  if (!date || !header) throw new Error(`${file.name}: missing date or "Model: … cases" line`);
  const modes = (header[3] as string).split(',').map((m) => m.trim());

  const top = tableRows(md);
  const score = (label: string) => {
    const cell = metric(top, label);
    return cell === undefined ? null : parseScore(cell);
  };
  const latencyCell = metric(top, 'Latency (Claude + matching)') ?? '';
  const latency = /median (\d+) ms, max (\d+) ms/.exec(latencyCell);
  const cost = /\$(\d+(?:\.\d+)?) total · \$(\d+(?:\.\d+)?) per case/.exec(
    metric(top, 'Claude cost (list prices)') ?? '',
  );

  const run: EvalRun = {
    file: file.name,
    date,
    model: header[1] as string,
    cases: Number(header[2]),
    recall: score('Items found (recall)'),
    precision: score('Correct items (precision)'),
    grams: score('Grams within range'),
    fcdbMatch: score('Correct FCDB match'),
    nonFood: score('Non-food → no items'),
    flagged: score('Items marked "Er det rigtigt?"'),
    errors: Number(metric(top, 'Errors') ?? 0),
    latency: latency ? { medianMs: Number(latency[1]), maxMs: Number(latency[2]) } : null,
    cost: cost ? { totalUsd: Number(cost[1]), perCaseUsd: Number(cost[2]) } : null,
  };

  const modeRows: EvalModeRow[] = tableRows(md, 'Per mode').map((r) => ({
    mode: r[0] as string,
    cases: Number(r[1]),
    recall: parseScore(r[2] ?? ''),
    precision: parseScore(r[3] ?? ''),
    grams: parseScore(r[4] ?? ''),
    fcdbMatch: parseScore(r[5] ?? ''),
  }));

  const cases = new Map<string, ParsedCase>();
  for (const r of tableRows(md, 'Cases')) {
    const id = r[0] as string;
    const inputCell = r[1] ?? '';
    const isPhoto = inputCell.startsWith('🖼');
    const input = parseInput(inputCell);
    const mode = isPhoto ? (input ? 'photo_voice' : 'photo') : (modes[0] ?? 'text');
    cases.set(id, { id, mode, input, items: parseItems(r[2] ?? '') });
  }

  const missLine = md.split(/\r?\n/).find((l) => l.includes('**Real misses:**')) ?? '';
  const missIds = [...missLine.matchAll(/\b([a-z]+-\d+)\b/g)].map((m) => m[1] as string);

  return { run, modes: modeRows, cases, missIds };
}

function latest(files: ResultFile[], pattern: RegExp): ResultFile {
  const hit = files
    .filter((f) => pattern.test(f.name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .at(-1);
  if (!hit) throw new Error(`No eval result matches ${pattern}`);
  return hit;
}

export function summarize(files: ResultFile[]): EvalSummary {
  const text = parseRun(latest(files, /^\d{4}-\d{2}-\d{2}\.md$/));
  const photo = parseRun(latest(files, /^\d{4}-\d{2}-\d{2}-photo\.md$/));
  const runs = { text, photo };

  const pick = (run: ParsedRun, id: string, kind: string): EvalCase => {
    const c = run.cases.get(id);
    if (!c) throw new Error(`Case ${id} is not in ${run.run.file} – update EXAMPLES`);
    return { ...c, kind };
  };

  return {
    text: text.run,
    photo: { ...photo.run, modes: photo.modes },
    examples: EXAMPLES.map((e) => pick(runs[e.run], e.id, e.kind)),
    misses: text.missIds.map((id) => pick(text, id, 'miss')),
  };
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const OUTPUT = join(root, 'apps/web/src/app/features/how-it-works/eval-summary.json');

export function readResults(dir = join(root, 'evals/results')): ResultFile[] {
  return readdirSync(dir)
    .filter((n) => n.endsWith('.md'))
    .map((name) => ({ name, content: readFileSync(join(dir, name), 'utf8') }));
}

async function main(): Promise<void> {
  const json = JSON.stringify(summarize(readResults()));
  const formatted = await format(json, {
    ...(await resolveConfig(OUTPUT)),
    filepath: OUTPUT,
  });
  if (process.argv.includes('--check')) {
    let current = '';
    try {
      current = readFileSync(OUTPUT, 'utf8');
    } catch {
      // Missing file → out of date.
    }
    if (current.replace(/\r\n/g, '\n') !== formatted) {
      console.error('eval-summary.json is out of date – run `npm run evals:summary`.');
      process.exit(1);
    }
    console.log('eval-summary.json is up to date.');
    return;
  }
  writeFileSync(OUTPUT, formatted);
  console.log(`Wrote ${OUTPUT}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
