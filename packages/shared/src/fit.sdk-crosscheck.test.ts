/**
 * Cross-check: our own FIT decoder (fit-decoder.ts) against Garmin's FIT SDK, which is only a
 * dev dependency (its licence forbids shipping it). Every fixture – and hand-built files that
 * use big-endian definitions, developer fields, compressed-timestamp headers and invalid
 * values – must give the same summary with both.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Decoder, Profile, Stream } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { ACTIVITY_MAX_DURATION_S, ACTIVITY_MAX_KCAL, type NewActivity } from './activities.js';
import { BASE, FitWriter, RUN_SUMMARY, fitTime, runFitBytes } from '../test/fit-writer.js';
import { FIT_SPORTS, decodeFit } from './fit-decoder.js';
import { localDateOf, parseFitActivities } from './fit.js';

const FIXTURES = join(import.meta.dirname, '../test/fixtures/fit');
const FIT_EPOCH_S = 631_065_600;
const utc = () => 0;

/** The summary computed from the SDK's decoded messages (the logic the app used before). */
function summaryWithSdk(bytes: Uint8Array): NewActivity[] | 'NO_ACTIVITY' | 'INVALID' {
  const stream = Stream.fromArrayBuffer(bytes.slice().buffer);
  const decoder = new Decoder(stream);
  if (!decoder.isFIT() || !decoder.checkIntegrity()) return 'INVALID';
  const { messages, errors } = decoder.read({ mergeHeartRates: false }) as unknown as {
    errors: unknown[];
    messages: {
      sessionMesgs?: Record<string, unknown>[];
      activityMesgs?: Record<string, unknown>[];
    };
  };
  void errors; // a partial read still returns the messages before the error
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const act = messages.activityMesgs?.[0];
  let offset = 0;
  if (act?.['timestamp'] instanceof Date && num(act['localTimestamp']) !== null) {
    const o = (num(act['localTimestamp']) ?? 0) - (act['timestamp'].getTime() / 1000 - FIT_EPOCH_S);
    offset = Math.round(o / 900) * 900;
  }
  const out: NewActivity[] = [];
  for (const s of messages.sessionMesgs ?? []) {
    const start = s['startTime'];
    if (!(start instanceof Date)) continue;
    const d = num(s['totalTimerTime']) ?? num(s['totalElapsedTime']);
    const durationS = d === null ? 0 : Math.round(d);
    if (durationS < 1 || durationS > ACTIVITY_MAX_DURATION_S) continue;
    const k = num(s['totalCalories']);
    out.push({
      date: localDateOf(start, offset),
      startedAt: start.toISOString(),
      sport: typeof s['sport'] === 'string' ? s['sport'] : 'generic',
      durationS,
      kcal: k === null || k > ACTIVITY_MAX_KCAL ? null : Math.round(k),
    });
  }
  return out.length ? out : 'NO_ACTIVITY';
}

function summaryWithOurs(bytes: Uint8Array): NewActivity[] | 'NO_ACTIVITY' | 'INVALID' {
  try {
    return parseFitActivities(bytes, { fallbackOffsetMinutes: utc });
  } catch (err) {
    return (err as { code?: string }).code === 'NO_ACTIVITY' ? 'NO_ACTIVITY' : 'INVALID';
  }
}

const { ENUM, UINT16, UINT32, SINT32 } = BASE;

/**
 * Big-endian session, developer fields on records, invalid values, local time +2 h. With
 * `compressed`, records and the activity use compressed-timestamp headers – which Garmin's JS
 * SDK rejects ("unexpected compressed timestamp header"), so that variant is checked against
 * the protocol rules only.
 */
function handBuilt(compressed = false): Uint8Array {
  const start = fitTime('2026-06-14T21:50:00Z');
  const end = start + 3725;
  const w = new FitWriter()
    .define(0, 0, [[0, 1, ENUM]])
    .data(0, [4]) // file_id.type = activity
    .define(
      1,
      20,
      [
        [253, 4, UINT32],
        [0, 4, SINT32],
        [1, 4, SINT32],
      ],
      {
        big: true,
        dev: [[0, 2, 0]],
      },
    )
    .data(1, [start, 664_000_000, 149_000_000]);
  // Records (and their developer bytes) – skipped by our decoder.
  if (compressed) {
    w.define(
      2,
      20,
      [
        [0, 4, SINT32],
        [1, 4, SINT32],
      ],
      { dev: [[1, 3, 0]] },
    );
    for (let t = 1; t <= 40; t += 3) w.data(2, [664_000_100 + t, 149_000_100], (start + t) & 0x1f);
  } else {
    for (let t = 1; t <= 40; t += 3) w.data(1, [start + t, 664_000_100 + t, 149_000_100]);
  }
  w.define(
    3,
    18,
    [
      [253, 4, UINT32],
      [2, 4, UINT32],
      [5, 1, ENUM],
      [7, 4, UINT32],
      [8, 4, UINT32],
      [11, 2, UINT16],
    ],
    { big: true },
  )
    .data(3, [end, start, 2, 3_725_000, 3_600_400, 630])
    // A second session with invalid timer time and calories (0xFF…): elapsed is used, no kcal.
    .data(3, [end + 60, end + 10, 11, 1_200_000, 0xffffffff, 0xffff]);
  // Activity, local time = UTC+2: via a compressed-timestamp header (no field 253) or normally.
  if (compressed) w.define(0, 34, [[5, 4, UINT32]]).data(0, [end + 70 + 7200], (end + 70) & 0x1f);
  else
    w.define(0, 34, [
      [253, 4, UINT32],
      [5, 4, UINT32],
    ]).data(0, [end + 70, end + 70 + 7200]);
  return w.file();
}

const HAND_BUILT_SUMMARY: NewActivity[] = [
  {
    date: '2026-06-14',
    startedAt: '2026-06-14T21:50:00.000Z',
    sport: 'cycling',
    durationS: 3600,
    kcal: 630,
  },
  {
    // 22:52:15 UTC = 00:52 local (UTC+2) → the next day. Timer time and kcal are invalid
    // (0xFF…): elapsed time is used and there are no calories.
    date: '2026-06-15',
    startedAt: '2026-06-14T22:52:15.000Z',
    sport: 'walking',
    durationS: 1200,
    kcal: null,
  },
];

describe('our FIT decoder vs Garmin’s FIT SDK', () => {
  const fixtures = readdirSync(FIXTURES).filter((f) => f.endsWith('.fit'));

  it.each(fixtures)('gives the same summary for fixture %s', (name) => {
    const bytes = new Uint8Array(readFileSync(join(FIXTURES, name)));
    expect(summaryWithOurs(bytes)).toEqual(summaryWithSdk(bytes));
  });

  it('gives the same summary for a hand-built file (big endian, developer fields, invalid values)', () => {
    const bytes = handBuilt();
    expect(summaryWithSdk(bytes)).toEqual(HAND_BUILT_SUMMARY);
    expect(summaryWithOurs(bytes)).toEqual(HAND_BUILT_SUMMARY);
  });

  it('also reads compressed-timestamp headers (which the JS SDK rejects)', () => {
    const bytes = handBuilt(true);
    expect(summaryWithSdk(bytes)).toBe('NO_ACTIVITY'); // SDK stops at the first one
    expect(summaryWithOurs(bytes)).toEqual(HAND_BUILT_SUMMARY);
    // The activity's timestamp came from the compressed header (5-bit offset rollover rules).
    expect(decodeFit(bytes).activities[0]?.timestamp).toBe(
      fitTime('2026-06-14T21:50:00Z') + 3725 + 70,
    );
  });

  it('the test writer’s run (used by the mobile tests) decodes identically with the SDK', () => {
    const bytes = runFitBytes();
    expect(summaryWithSdk(bytes)).toEqual([RUN_SUMMARY]);
    expect(summaryWithOurs(bytes)).toEqual([RUN_SUMMARY]);
  });

  it('reads a 12-byte header the same way', () => {
    const w = new FitWriter()
      .define(0, 18, [
        [2, 4, UINT32],
        [5, 1, ENUM],
        [8, 4, UINT32],
        [11, 2, UINT16],
      ])
      .data(0, [fitTime('2026-11-22T07:30:00Z'), 1, 2_712_000, 512]);
    const bytes = w.file(12);
    expect(summaryWithOurs(bytes)).toEqual(summaryWithSdk(bytes));
  });

  it('rejects the same damaged files as the SDK', () => {
    const good = new Uint8Array(readFileSync(join(FIXTURES, 'run-gps.fit')));
    const flipped = good.slice();
    flipped[60] = (flipped[60] ?? 0) ^ 0xff;
    for (const bad of [flipped, good.slice(0, 200), handBuilt().slice(0, 100)]) {
      expect(summaryWithSdk(bad)).toBe('INVALID');
      expect(summaryWithOurs(bad)).toBe('INVALID');
    }
  });

  it('spells every sport like the SDK profile (FIT type "sport")', () => {
    const sdk = Profile.types['sport'] as Record<string, string>;
    const sdkWithoutAll = Object.fromEntries(Object.entries(sdk).filter(([k]) => k !== '254'));
    expect(Object.fromEntries(Object.entries(FIT_SPORTS).map(([k, v]) => [String(k), v]))).toEqual(
      sdkWithoutAll,
    );
  });
});
