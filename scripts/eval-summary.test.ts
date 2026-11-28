import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  EXAMPLES,
  parseInput,
  parseItems,
  parseScore,
  readResults,
  summarize,
  tableRows,
} from './eval-summary.js';

test('parseScore reads "pct % (hits/total)" and treats "–" as missing', () => {
  assert.deepEqual(parseScore('100 % (114/114)'), { pct: 100, hits: 114, total: 114 });
  assert.deepEqual(parseScore(' 96 % (78/81) '), { pct: 96, hits: 78, total: 81 });
  assert.equal(parseScore('– (0/0)'), null);
  assert.equal(parseScore('–'), null);
});

test('parseItems reads matches, missing matches, flags and multiMeal suffixes', () => {
  assert.deepEqual(parseItems('rugbrød → Rugbrød, fuldkorn 90 g; frikadelle → (ingen) 100 g ⚠'), [
    { name: 'rugbrød', match: 'Rugbrød, fuldkorn', grams: 90, flagged: false },
    { name: 'frikadelle', match: null, grams: 100, flagged: true },
  ]);
  assert.deepEqual(parseItems('havregryn → Havregryn, uspec. 40 g [0/breakfast]'), [
    { name: 'havregryn', match: 'Havregryn, uspec.', grams: 40, flagged: false },
  ]);
  assert.deepEqual(parseItems('(tom)'), []);
  assert.throws(() => parseItems('nonsense'));
});

test('parseInput takes the quoted text, or nothing for a photo without speech', () => {
  assert.equal(parseInput('“en kop te”'), 'en kop te');
  assert.equal(parseInput('🖼 a.png “To frikadeller” (selvrettelse)'), 'To frikadeller');
  assert.equal(parseInput('🖼 a.png (lille billede)'), '');
});

test('tableRows skips the header and separator and stops at the table end', () => {
  const md =
    '# T\n\n| A | B |\n|---|---|\n| x | 1 |\n| y | 2 |\n\n## Cases\n\n| C |\n|---|\n| z |\n';
  assert.deepEqual(tableRows(md), [
    ['x', '1'],
    ['y', '2'],
  ]);
  assert.deepEqual(tableRows(md, 'Cases'), [['z']]);
  assert.deepEqual(tableRows(md, 'Missing'), []);
});

test('summarize picks the newest text and photo runs and ignores beta runs', () => {
  const run = (model: string, cases: number, mode: string, rows: string) =>
    `# x\n\nModel: \`${model}\` · ${cases} cases (mode: ${mode}) · pipeline\n\n| Metric | Result |\n|---|---|\n${rows}\n\n## Cases\n\n| Case | Input | Result | Problems |\n|---|---|---|---|\n| varm-03 | “a” | a → (ingen) 10 g ⚠ | ✓ |\n| tale-01 | “b” | b → B 5 g | ✓ |\n| halv-03 | “c” | c → C 5 g | ✓ |\n| inject-02 | “d” | d → D 5 g | ✓ |\n| ikke-01 | “e” | (tom) | ✓ |\n| varm-01 | “f” | f → (ingen) 5 g ⚠ | f: matched (ingen) |\n| pv-02 | 🖼 p.png “g” | g → G 5 g | ✓ |\n\n- **Real misses:** varm-01 (no match).\n`;
  const summary = summarize([
    { name: '2026-01-01.md', content: run('old', 1, 'text', '| Errors | 9 |') },
    {
      name: '2026-01-02.md',
      content: run(
        'new',
        7,
        'text',
        '| Items found (recall) | 50 % (1/2) |\n| Errors | 0 |\n| Latency (Claude + matching) | median 2125 ms, max 3974 ms |\n| Claude cost (list prices) | $0.167 total · $0.0025 per case |',
      ),
    },
    { name: '2026-01-03-refine.md', content: 'not a run' },
    { name: '2026-01-01-photo.md', content: run('photo', 2, 'photo_voice, photo', '') },
  ]);
  assert.equal(summary.text.model, 'new');
  assert.equal(summary.text.date, '2026-01-02');
  assert.deepEqual(summary.text.recall, { pct: 50, hits: 1, total: 2 });
  assert.deepEqual(summary.text.latency, { medianMs: 2125, maxMs: 3974 });
  assert.deepEqual(summary.text.cost, { totalUsd: 0.167, perCaseUsd: 0.0025 });
  assert.equal(summary.photo.model, 'photo');
  assert.equal(summary.examples.length, EXAMPLES.length);
  assert.equal(summary.examples.find((e) => e.id === 'pv-02')?.mode, 'photo_voice');
  assert.deepEqual(
    summary.misses.map((m) => m.id),
    ['varm-01'],
  );
});

test('the committed results can be summarized (every example case exists)', () => {
  const summary = summarize(readResults());
  assert.ok(summary.text.cases >= 40, 'at least 40 Danish text cases (TODO 6)');
  assert.ok(summary.text.recall && summary.text.precision && summary.text.fcdbMatch);
  assert.ok(summary.photo.modes.length >= 2);
});
