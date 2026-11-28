import { Encoder } from '@garmin/fitsdk';

/** Seconds between the Unix epoch and the FIT epoch (1989-12-31T00:00:00Z). */
const FIT_EPOCH_S = 631_065_600;
// FIT global message numbers (FIT profile): file_id 0, session 18, record 20, activity 34.
const M = { FILE_ID: 0, SESSION: 18, RECORD: 20, ACTIVITY: 34 } as const;

/**
 * A real .FIT file written by Garmin's SDK encoder (the same run as run-gps.fit from
 * scripts/make-fit-fixtures.ts): 2026-11-22 07:30 UTC, watch at UTC+1, 2712 s timer time,
 * 512 kcal, with a GPS + heart-rate record that must never leave the parser.
 */
export function runFitBytes(): Uint8Array {
  const start = new Date('2026-11-22T07:30:00Z');
  const end = new Date(start.getTime() + 2800_000);
  const enc = new Encoder();
  const write = (num: number, msg: Record<string, unknown>) => enc.onMesg(num, msg as never);
  write(M.FILE_ID, {
    type: 'activity',
    manufacturer: 'development',
    product: 1,
    timeCreated: start,
  });
  write(M.RECORD, {
    timestamp: start,
    positionLat: 664_000_000,
    positionLong: 149_000_000,
    heartRate: 120,
  });
  write(M.SESSION, {
    messageIndex: 0,
    timestamp: end,
    startTime: start,
    totalElapsedTime: 2800,
    totalTimerTime: 2712,
    sport: 'running',
    totalCalories: 512,
  });
  write(M.ACTIVITY, {
    timestamp: end,
    numSessions: 1,
    type: 'manual',
    localTimestamp: end.getTime() / 1000 - FIT_EPOCH_S + 3600,
  });
  return new Uint8Array(enc.close());
}

/** What the parser must return for runFitBytes(). */
export const RUN_SUMMARY = {
  date: '2026-11-22',
  startedAt: '2026-11-22T07:30:00.000Z',
  sport: 'running',
  durationS: 2712,
  kcal: 512,
};
