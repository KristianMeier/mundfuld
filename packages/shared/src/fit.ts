import { Decoder, Stream } from '@garmin/fitsdk';
import { unzipSync } from 'fflate';
import { ACTIVITY_MAX_DURATION_S, ACTIVITY_MAX_KCAL, type NewActivity } from './activities.js';

/**
 * .FIT activity file → activity summaries (beta "garmin", SPEC.md 15.1). Runs ON THE DEVICE
 * (browser or the React Native app), never on the server: the file's GPS track, heart rate and
 * other records are decoded here and thrown away. Only `NewActivity` (date, start time, sport,
 * duration, kcal) is sent to the API.
 *
 * Uses Garmin's official FIT JavaScript SDK (@garmin/fitsdk). Not exported from the package
 * index – import '@mundfuld/shared/fit' lazily (the SDK's profile is ~1 MB).
 *
 * Fields (FIT profile, message `session`):
 *  - start_time → `startedAt` (UTC) and the local date (see `localDateOf`),
 *  - sport → `sport` (FIT enum name, e.g. "running"),
 *  - total_timer_time (time without pauses; total_elapsed_time as fallback) → `durationS`,
 *  - total_calories → `kcal`. The FIT profile only says "kcal"; it does not say whether resting
 *    (BMR) calories are included, and Garmin devices usually count them in. The UI therefore
 *    says "ifølge uret" and never claims the number is "active" calories.
 */

/** Seconds between the Unix epoch and the FIT epoch (1989-12-31T00:00:00Z). */
const FIT_EPOCH_S = 631_065_600;
/** Real UTC offsets lie within −12 h … +14 h. */
const MAX_OFFSET_S = 14 * 3600;

/** Largest file the apps read (a long GPS activity is a few MB; Garmin's zip is smaller). */
export const ACTIVITY_FILE_MAX_BYTES = 25 * 1024 * 1024;
/** Largest .fit inside a zip, uncompressed (guards against zip bombs). */
const ZIP_ENTRY_MAX_BYTES = 50 * 1024 * 1024;

export type FitErrorCode = 'NOT_FIT' | 'CORRUPT' | 'NO_ACTIVITY' | 'TOO_BIG';

export class FitParseError extends Error {
  constructor(
    readonly code: FitErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'FitParseError';
  }
}

type FitSession = {
  startTime?: unknown;
  sport?: unknown;
  totalTimerTime?: unknown;
  totalElapsedTime?: unknown;
  totalCalories?: unknown;
};
type FitActivityMesg = { timestamp?: unknown; localTimestamp?: unknown };
type FitMessages = {
  fileIdMesgs?: { type?: unknown }[];
  sessionMesgs?: FitSession[];
  activityMesgs?: FitActivityMesg[];
};

export type ParseFitOptions = {
  /**
   * UTC offset in minutes (east positive) to use when the file has no local time
   * (activity.local_timestamp). Default: the device's own time zone at the start time.
   */
  fallbackOffsetMinutes?: (start: Date) => number;
};

const deviceOffsetMinutes = (d: Date) => -d.getTimezoneOffset();

const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;

/**
 * What the apps call with the picked file: a .fit file, or the .zip that Garmin Connect's
 * "Eksportér original" downloads (every .fit inside is read; the zip is unpacked in memory).
 */
export function parseActivityFile(
  bytes: Uint8Array | ArrayBuffer,
  opts: ParseFitOptions = {},
): NewActivity[] {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (data.byteLength > ACTIVITY_FILE_MAX_BYTES) {
    throw new FitParseError('TOO_BIG', 'The file is too big.');
  }
  if (!isZip(data)) return parseFitActivities(data, opts);

  let tooBig = false;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, {
      filter: (f) => {
        if (!/\.fit$/i.test(f.name)) return false;
        if (f.originalSize > ZIP_ENTRY_MAX_BYTES) tooBig = true;
        return !tooBig;
      },
    });
  } catch {
    throw new FitParseError('CORRUPT', 'The zip file could not be read.');
  }
  if (tooBig) throw new FitParseError('TOO_BIG', 'A file in the zip is too big.');
  const fits = Object.keys(files)
    .sort()
    .map((name) => files[name] as Uint8Array);
  if (fits.length === 0) throw new FitParseError('NOT_FIT', 'The zip has no .fit file.');

  const activities: NewActivity[] = [];
  let firstError: unknown = null;
  for (const fit of fits) {
    try {
      activities.push(...parseFitActivities(fit, opts));
    } catch (err) {
      firstError ??= err;
    }
  }
  if (activities.length === 0) throw firstError;
  return activities;
}

/** Decodes a .FIT file and returns one summary per session (a multisport file has several). */
export function parseFitActivities(
  bytes: Uint8Array | ArrayBuffer,
  opts: ParseFitOptions = {},
): NewActivity[] {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  // slice() copies into an ArrayBuffer of exactly the file's size (the SDK reads the whole buffer).
  const stream = Stream.fromArrayBuffer(data.slice().buffer);
  if (!Decoder.isFIT(stream)) {
    throw new FitParseError('NOT_FIT', 'The file is not a FIT file.');
  }
  const decoder = new Decoder(stream);
  if (!decoder.checkIntegrity()) {
    throw new FitParseError('CORRUPT', 'The FIT file is damaged (size or CRC).');
  }
  const { messages, errors } = decoder.read({
    // Records (GPS, heart rate …) are decoded by the SDK but never leave this function.
    mergeHeartRates: false,
    decodeMemoGlobs: false,
  }) as unknown as { messages: FitMessages; errors: unknown[] };

  const sessions = messages.sessionMesgs ?? [];
  if (sessions.length === 0) {
    if (errors.length > 0) throw new FitParseError('CORRUPT', 'The FIT file could not be read.');
    throw new FitParseError('NO_ACTIVITY', 'The FIT file has no activity (no session).');
  }

  const fileOffsetS = localOffsetSeconds(messages.activityMesgs?.[0]);
  const fallback = opts.fallbackOffsetMinutes ?? deviceOffsetMinutes;

  const activities: NewActivity[] = [];
  for (const s of sessions) {
    if (!(s.startTime instanceof Date) || Number.isNaN(s.startTime.getTime())) continue;
    const duration = finite(s.totalTimerTime) ?? finite(s.totalElapsedTime);
    const durationS = duration === null ? 0 : Math.round(duration);
    if (durationS < 1 || durationS > ACTIVITY_MAX_DURATION_S) continue;
    const kcalRaw = finite(s.totalCalories);
    const kcal =
      kcalRaw === null || kcalRaw < 0 || kcalRaw > ACTIVITY_MAX_KCAL ? null : Math.round(kcalRaw);
    const offsetS = fileOffsetS ?? fallback(s.startTime) * 60;
    activities.push({
      date: localDateOf(s.startTime, offsetS),
      startedAt: s.startTime.toISOString(),
      sport: sportName(s.sport),
      durationS,
      kcal,
    });
  }
  if (activities.length === 0) {
    throw new FitParseError('NO_ACTIVITY', 'The FIT file has no usable activity.');
  }
  return activities;
}

/**
 * The watch's UTC offset from the activity message: local_timestamp (seconds since the FIT
 * epoch, in local time) minus timestamp (UTC). Rounded to 15 minutes; null if missing/absurd.
 */
function localOffsetSeconds(activity: FitActivityMesg | undefined): number | null {
  if (!activity || !(activity.timestamp instanceof Date)) return null;
  const local = finite(activity.localTimestamp);
  if (local === null) return null;
  const utcS = activity.timestamp.getTime() / 1000 - FIT_EPOCH_S;
  const offset = Math.round((local - utcS) / 900) * 900;
  return Math.abs(offset) <= MAX_OFFSET_S ? offset : null;
}

/** YYYY-MM-DD of `utc` shifted by the offset (UTC arithmetic, never the device's zone). */
export function localDateOf(utc: Date, offsetS: number): string {
  return new Date(utc.getTime() + offsetS * 1000).toISOString().slice(0, 10);
}

function sportName(sport: unknown): string {
  return typeof sport === 'string' && /^[a-z][A-Za-z0-9]{0,39}$/.test(sport) ? sport : 'generic';
}

function finite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}
