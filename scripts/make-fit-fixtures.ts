/**
 * Writes the .FIT test fixtures in packages/shared/test/fixtures/fit/ with Garmin's own FIT
 * JavaScript SDK encoder (@garmin/fitsdk), so the parser is tested on real FIT bytes (header,
 * definitions, CRC) instead of hand-made decoder output.
 *
 *   npx tsx scripts/make-fit-fixtures.ts
 *
 * The files are synthetic activities (made-up route near Copenhagen); the expected values in
 * fit.test.ts are the inputs below, read back by the SDK decoder. Deterministic: re-running
 * gives identical files.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Encoder, Profile } from '@garmin/fitsdk';

const OUT = join(import.meta.dirname, '../packages/shared/test/fixtures/fit');
/** Seconds between the Unix epoch and the FIT epoch (1989-12-31T00:00:00Z). */
const FIT_EPOCH_S = 631_065_600;

type Msg = Record<string, unknown>;
/** FIT global message numbers, checked against the SDK profile below. */
const M = { FILE_ID: 0, SESSION: 18, LAP: 19, RECORD: 20, EVENT: 21, ACTIVITY: 34 } as const;
for (const [name, num] of Object.entries(M)) {
  if (Profile.MesgNum[name] !== num) throw new Error(`MesgNum.${name} is not ${num}`);
}

/** Degrees → FIT semicircles. */
const semicircles = (deg: number) => Math.round(deg * (2 ** 31 / 180));
const fitLocal = (utc: Date, offsetH: number) =>
  utc.getTime() / 1000 - FIT_EPOCH_S + offsetH * 3600;
const at = (start: Date, s: number) => new Date(start.getTime() + s * 1000);

type SessionSpec = {
  start: Date;
  sport: string;
  subSport?: string;
  timerS: number;
  elapsedS: number;
  kcal?: number;
  distanceM: number;
};

function encode(opts: {
  sessions: SessionSpec[];
  /** UTC offset of the watch in hours; omitted = no activity message (no local time). */
  offsetH?: number;
  records?: boolean;
}): Uint8Array {
  const enc = new Encoder();
  const write = (num: number, msg: Msg) => enc.onMesg(num, msg as never);
  const first = opts.sessions[0]!;
  const last = opts.sessions[opts.sessions.length - 1]!;
  const end = at(last.start, last.elapsedS);

  write(M.FILE_ID, {
    type: 'activity',
    manufacturer: 'development',
    product: 1,
    serialNumber: 1234,
    timeCreated: first.start,
  });
  write(M.EVENT, { timestamp: first.start, event: 'timer', eventType: 'start' });

  opts.sessions.forEach((s, i) => {
    if (opts.records) {
      // A short GPS track with heart rate: these must never leave the parser.
      for (let t = 0; t <= 60; t += 10) {
        write(M.RECORD, {
          timestamp: at(s.start, t),
          positionLat: semicircles(55.6761 + t * 0.00001),
          positionLong: semicircles(12.5683 + t * 0.00002),
          heartRate: 120 + t / 2,
          distance: t * 3,
        });
      }
    }
    write(M.LAP, {
      messageIndex: i,
      timestamp: at(s.start, s.elapsedS),
      startTime: s.start,
      totalElapsedTime: s.elapsedS,
      totalTimerTime: s.timerS,
      sport: s.sport,
      event: 'lap',
      eventType: 'stop',
    });
    write(M.SESSION, {
      messageIndex: i,
      timestamp: at(s.start, s.elapsedS),
      startTime: s.start,
      totalElapsedTime: s.elapsedS,
      totalTimerTime: s.timerS,
      totalDistance: s.distanceM,
      sport: s.sport,
      ...(s.subSport ? { subSport: s.subSport } : {}),
      ...(s.kcal !== undefined ? { totalCalories: s.kcal } : {}),
      firstLapIndex: i,
      numLaps: 1,
      event: 'session',
      eventType: 'stop',
    });
  });

  write(M.EVENT, { timestamp: end, event: 'timer', eventType: 'stopAll' });
  if (opts.offsetH !== undefined) {
    write(M.ACTIVITY, {
      timestamp: end,
      totalTimerTime: opts.sessions.reduce((sum, s) => sum + s.timerS, 0),
      numSessions: opts.sessions.length,
      type: 'manual',
      event: 'activity',
      eventType: 'stop',
      localTimestamp: fitLocal(end, opts.offsetH),
    });
  }
  return enc.close();
}

const files: Record<string, Uint8Array> = {
  // Morning run in Copenhagen in winter (UTC+1), with GPS and heart-rate records.
  'run-gps.fit': encode({
    sessions: [
      {
        start: new Date('2026-11-22T07:30:00Z'),
        sport: 'running',
        subSport: 'street',
        timerS: 2712,
        elapsedS: 2800,
        kcal: 512,
        distanceM: 8040,
      },
    ],
    offsetH: 1,
    records: true,
  }),
  // A ride that starts 23:30 UTC = 00:30 local (UTC+1): the local date is the next day.
  'late-ride.fit': encode({
    sessions: [
      {
        start: new Date('2026-11-22T23:30:00Z'),
        sport: 'cycling',
        timerS: 3600,
        elapsedS: 3725,
        kcal: 630,
        distanceM: 28_500,
      },
    ],
    offsetH: 1,
  }),
  // Two sessions (swim + bike), the swim without calories, and no activity message (no local
  // time in the file → the parser falls back to the device's time zone).
  'multisport.fit': encode({
    sessions: [
      {
        start: new Date('2026-06-14T06:00:00Z'),
        sport: 'swimming',
        subSport: 'openWater',
        timerS: 1500,
        elapsedS: 1520,
        distanceM: 1500,
      },
      {
        start: new Date('2026-06-14T06:30:00Z'),
        sport: 'cycling',
        timerS: 4380,
        elapsedS: 4400,
        kcal: 980,
        distanceM: 40_000,
      },
    ],
  }),
};

// A FIT file without any session (e.g. a settings file): nothing to import.
{
  const enc = new Encoder();
  enc.onMesg(M.FILE_ID, {
    type: 'settings',
    manufacturer: 'development',
    product: 1,
    timeCreated: new Date('2026-11-22T07:00:00Z'),
  } as never);
  files['no-session.fit'] = enc.close();
}

mkdirSync(OUT, { recursive: true });
for (const [name, bytes] of Object.entries(files)) {
  writeFileSync(join(OUT, name), bytes);
  console.log(`${name}: ${bytes.byteLength} bytes`);
}
