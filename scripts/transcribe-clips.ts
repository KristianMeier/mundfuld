/**
 * Sends Kristian's 18 Danish voice clips through the real ElevenLabs Scribe transcriber (the same
 * code and keyterms the app uses) and writes pictures-and-voice/voice-notes/TRANSSKRIPTIONER.md
 * with the expected sentence (from MANUSKRIPT.md) next to Scribe's transcript.
 *
 *   npx tsx --env-file=.env scripts/transcribe-clips.ts
 *
 * Costs money (18 short Scribe calls). Run it once; it retries a clip once on a transient error.
 * The "Kommentar" column is left as "–" for a human to fill in.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  SCRIBE_LANGUAGE,
  SCRIBE_MODEL,
  ScribeError,
  transcriberFromEnv,
} from '../apps/api/src/services/scribe.js';
import { KEYTERMS_DA } from '../apps/api/src/prompts/keyterms.da.js';

const DIR = 'pictures-and-voice/voice-notes';
const OUT = path.join(DIR, 'TRANSSKRIPTIONER.md');
const CLIPS = Array.from({ length: 18 }, (_, i) => i + 1);

type ClipResult = {
  clip: number;
  expected: string;
  transcript: string | null;
  seconds: number | null;
  error: string | null;
  attempts: number;
};

/** Clip number → the sentence in quotes from MANUSKRIPT.md's two tables. */
async function expectedSentences(): Promise<Map<number, string>> {
  const md = await readFile(path.join(DIR, 'MANUSKRIPT.md'), 'utf8');
  const out = new Map<number, string>();
  for (const line of md.split(/\r?\n/)) {
    const row = /^\|\s*(\d+)\s*\|/.exec(line);
    const quote = /"([^"]+)"/.exec(line);
    if (row?.[1] && quote?.[1] && !out.has(Number(row[1]))) out.set(Number(row[1]), quote[1]);
  }
  return out;
}

/** A timeout, network failure or 5xx/429 is worth one retry; a 4xx validation error is not. */
function isTransient(err: unknown): boolean {
  if (!(err instanceof ScribeError)) return false;
  if (err.code === 'AI_TIMEOUT') return true;
  if (err.code !== 'AI_FAILED') return false;
  const status = /returned (\d{3})/.exec(err.message)?.[1];
  return status === undefined || status === '429' || status.startsWith('5');
}

function describe(err: unknown): string {
  if (err instanceof ScribeError) return `${err.code}: ${err.message}`;
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}

function cell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

async function main(): Promise<void> {
  if (!process.env['ELEVENLABS_API_KEY']) throw new Error('ELEVENLABS_API_KEY is not set');
  if (process.env['MOCK_AI'] === 'true')
    throw new Error('MOCK_AI=true – this script needs the real Scribe');
  const transcriber = transcriberFromEnv();
  const expected = await expectedSentences();
  const results: ClipResult[] = [];

  for (const clip of CLIPS) {
    const filename = `${clip}.m4a`;
    const buffer = new Uint8Array(await readFile(path.join(DIR, filename)));
    const result: ClipResult = {
      clip,
      expected: expected.get(clip) ?? '(ikke i manuskriptet)',
      transcript: null,
      seconds: null,
      error: null,
      attempts: 0,
    };
    for (let attempt = 1; attempt <= 2; attempt++) {
      result.attempts = attempt;
      try {
        const r = await transcriber.transcribe({ buffer, mimeType: 'audio/mp4', filename });
        result.transcript = r.text;
        result.seconds = r.seconds;
        result.error = null;
        break;
      } catch (err) {
        result.error = describe(err);
        if (err instanceof ScribeError && err.code === 'EMPTY_TRANSCRIPT')
          result.seconds = err.seconds;
        if (attempt === 1 && isTransient(err)) continue;
        break;
      }
    }
    results.push(result);
    console.log(JSON.stringify(result));
  }

  const lines = [
    '# Transskriptioner af lydklip (ElevenLabs Scribe)',
    '',
    `Kørt ${new Date().toISOString().slice(0, 10)} med model \`${SCRIBE_MODEL}\`, sprog \`${SCRIBE_LANGUAGE}\` og ${KEYTERMS_DA.length} madord som keyterms – samme kode som appen bruger.`,
    '',
    '| # | Forventet (manuskript) | Scribe skrev | Varighed | Kommentar |',
    '|---|---|---|---|---|',
    ...results.map((r) => {
      const heard = r.transcript ?? `**Fejl:** ${r.error ?? 'ukendt'}`;
      const secs = r.seconds === null ? '–' : `${r.seconds.toFixed(1)} s`;
      return `| ${r.clip} | ${cell(r.expected)} | ${cell(heard)} | ${secs} | – |`;
    }),
    '',
  ];
  await writeFile(OUT, lines.join('\n'), 'utf8');
  console.log(`Wrote ${OUT}`);
}

main().catch((err: unknown) => {
  console.error(describe(err));
  process.exit(1);
});
