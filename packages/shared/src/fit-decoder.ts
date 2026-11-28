/**
 * A minimal decoder for the FIT protocol (Garmin's "Flexible and Interoperable Data Transfer"
 * binary format), written for Mundfuld from the public protocol description. It decodes ONLY
 * the fields the activity summary needs and skips everything else (records with GPS and heart
 * rate are stepped over without being read or allocated):
 *
 *  - session (global message 18): start_time (2), sport (5), total_elapsed_time (7),
 *    total_timer_time (8), total_calories (11), timestamp (253)
 *  - activity (34): timestamp (253), local_timestamp (5)
 *
 * Supported: 12/14-byte file header (+ header CRC when non-zero), file CRC, chained FIT files,
 * definition messages (little/big endian, developer-data fields are skipped), normal and
 * compressed-timestamp record headers, FIT invalid values (0xFF…/0x7F… and 0 for "z" types)
 * read as missing.
 *
 * Why not Garmin's SDK: its licence lets us use the FIT protocol in our own software but
 * forbids distributing the SDK itself (docs/decisions/beta-garmin.md). The SDK is only a dev
 * dependency (fixture generator + a cross-check test, fit.sdk-crosscheck.test.ts).
 */

export class FitFormatError extends Error {
  constructor(
    readonly kind: 'NOT_FIT' | 'CORRUPT',
    message: string,
  ) {
    super(message);
    this.name = 'FitFormatError';
  }
}

/** Raw values as stored (seconds since the FIT epoch, ms for times); undefined = missing. */
export type FitSessionRaw = {
  startTime?: number;
  sport?: number;
  totalElapsedTimeMs?: number;
  totalTimerTimeMs?: number;
  totalCalories?: number;
  timestamp?: number;
};
export type FitActivityRaw = { timestamp?: number; localTimestamp?: number };
export type FitDecoded = { sessions: FitSessionRaw[]; activities: FitActivityRaw[] };

const MESG_SESSION = 18;
const MESG_ACTIVITY = 34;
const FIELD_TIMESTAMP = 253;

/** FIT base types we read: number → [size, signed?, invalid value]. Others are skipped. */
const BASE_TYPES: Record<number, { size: number; invalid: number }> = {
  0x00: { size: 1, invalid: 0xff }, // enum
  0x02: { size: 1, invalid: 0xff }, // uint8
  0x0a: { size: 1, invalid: 0x00 }, // uint8z
  0x84: { size: 2, invalid: 0xffff }, // uint16
  0x8b: { size: 2, invalid: 0x0000 }, // uint16z
  0x86: { size: 4, invalid: 0xffffffff }, // uint32
  0x8c: { size: 4, invalid: 0x00000000 }, // uint32z
};

type FieldDef = { num: number; offset: number; size: number; baseType: number };
type Definition = {
  global: number;
  littleEndian: boolean;
  /** Total bytes of one data message (fields + developer fields). */
  size: number;
  /** Fields we read for this message (only for session/activity). */
  fields: FieldDef[];
  /** Offset of field 253 (uint32 timestamp) for compressed-timestamp bookkeeping, or -1. */
  timestampOffset: number;
};

const CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401,
  0x5000, 0x9c01, 0x8801, 0x4400,
];

/** FIT CRC-16 over bytes[start, end). */
export function fitCrc(bytes: Uint8Array, start: number, end: number): number {
  let crc = 0;
  for (let i = start; i < end; i++) {
    const b = bytes[i] ?? 0;
    let tmp = CRC_TABLE[crc & 0xf] ?? 0;
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ (CRC_TABLE[b & 0xf] ?? 0);
    tmp = CRC_TABLE[crc & 0xf] ?? 0;
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ (CRC_TABLE[(b >> 4) & 0xf] ?? 0);
  }
  return crc;
}

/** True if the bytes start with a FIT file header (".FIT" at offset 8). */
export function isFitHeader(bytes: Uint8Array, at = 0): boolean {
  const size = bytes[at] ?? 0;
  return (
    (size === 12 || size === 14) &&
    bytes.length >= at + 12 &&
    bytes[at + 8] === 0x2e && // .
    bytes[at + 9] === 0x46 && // F
    bytes[at + 10] === 0x49 && // I
    bytes[at + 11] === 0x54 // T
  );
}

/** Decodes the session and activity messages of a FIT file (or chained FIT files). */
export function decodeFit(bytes: Uint8Array): FitDecoded {
  if (!isFitHeader(bytes)) throw new FitFormatError('NOT_FIT', 'Not a FIT file.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: FitDecoded = { sessions: [], activities: [] };
  let at = 0;
  while (at < bytes.length) {
    if (!isFitHeader(bytes, at)) {
      // Trailing padding (zeros) after the last file is tolerated; anything else is damage.
      if (bytes.subarray(at).every((b) => b === 0)) break;
      throw new FitFormatError('CORRUPT', 'Unexpected bytes after the FIT file.');
    }
    at = decodeOne(bytes, view, at, out);
  }
  return out;
}

/** Decodes one FIT file starting at `start`; returns the offset after its CRC. */
function decodeOne(bytes: Uint8Array, view: DataView, start: number, out: FitDecoded): number {
  const headerSize = bytes[start] ?? 0;
  const dataSize = view.getUint32(start + 4, true);
  const dataStart = start + headerSize;
  const dataEnd = dataStart + dataSize;
  if (dataEnd + 2 > bytes.length) throw new FitFormatError('CORRUPT', 'The FIT file is truncated.');
  if (headerSize === 14) {
    const headerCrc = view.getUint16(start + 12, true);
    if (headerCrc !== 0 && headerCrc !== fitCrc(bytes, start, start + 12)) {
      throw new FitFormatError('CORRUPT', 'FIT header CRC mismatch.');
    }
  }
  if (view.getUint16(dataEnd, true) !== fitCrc(bytes, start, dataEnd)) {
    throw new FitFormatError('CORRUPT', 'FIT file CRC mismatch.');
  }

  const defs: (Definition | undefined)[] = new Array(16);
  let lastTimestamp: number | undefined;
  let p = dataStart;
  const need = (n: number) => {
    if (p + n > dataEnd) throw new FitFormatError('CORRUPT', 'A FIT message runs past the end.');
  };

  while (p < dataEnd) {
    const header = bytes[p] ?? 0;
    p += 1;

    if (header & 0x80) {
      // Compressed timestamp header: data message, local type in bits 5–6, 5-bit time offset.
      const def = defs[(header >> 5) & 0x03];
      if (!def) throw new FitFormatError('CORRUPT', 'Data message without a definition.');
      const offset = header & 0x1f;
      let ts: number | undefined;
      if (lastTimestamp !== undefined) {
        ts = (lastTimestamp & ~0x1f) + offset;
        if (offset < (lastTimestamp & 0x1f)) ts += 0x20;
        ts >>>= 0;
        lastTimestamp = ts;
      }
      need(def.size);
      readData(view, p, def, out, ts);
      p += def.size;
      continue;
    }

    const local = header & 0x0f;
    if (header & 0x40) {
      // Definition message.
      need(5);
      const littleEndian = bytes[p + 1] === 0;
      const global = view.getUint16(p + 2, littleEndian);
      const numFields = bytes[p + 4] ?? 0;
      p += 5;
      need(numFields * 3);
      const wanted = global === MESG_SESSION || global === MESG_ACTIVITY;
      const fields: FieldDef[] = [];
      let size = 0;
      let timestampOffset = -1;
      for (let i = 0; i < numFields; i++) {
        const num = bytes[p] ?? 0;
        const fieldSize = bytes[p + 1] ?? 0;
        const baseType = bytes[p + 2] ?? 0;
        if (num === FIELD_TIMESTAMP && fieldSize === 4) timestampOffset = size;
        if (wanted) fields.push({ num, offset: size, size: fieldSize, baseType });
        size += fieldSize;
        p += 3;
      }
      if (header & 0x20) {
        // Developer data fields: only their sizes matter (their bytes are skipped).
        need(1);
        const numDev = bytes[p] ?? 0;
        p += 1;
        need(numDev * 3);
        for (let i = 0; i < numDev; i++) size += bytes[p + i * 3 + 1] ?? 0;
        p += numDev * 3;
      }
      defs[local] = { global, littleEndian, size, fields, timestampOffset };
      continue;
    }

    // Normal data message.
    const def = defs[local];
    if (!def) throw new FitFormatError('CORRUPT', 'Data message without a definition.');
    need(def.size);
    if (def.timestampOffset >= 0) {
      const ts = view.getUint32(p + def.timestampOffset, def.littleEndian);
      if (ts !== 0xffffffff) lastTimestamp = ts;
    }
    readData(view, p, def, out, undefined);
    p += def.size;
  }
  return dataEnd + 2;
}

function readValue(view: DataView, at: number, f: FieldDef, littleEndian: boolean) {
  const type = BASE_TYPES[f.baseType];
  if (!type || type.size !== f.size) return undefined; // arrays/other types: not ours
  const v =
    type.size === 1
      ? view.getUint8(at)
      : type.size === 2
        ? view.getUint16(at, littleEndian)
        : view.getUint32(at, littleEndian);
  return v === type.invalid ? undefined : v;
}

function readData(
  view: DataView,
  at: number,
  def: Definition,
  out: FitDecoded,
  compressedTimestamp: number | undefined,
): void {
  if (def.fields.length === 0) return; // not a session/activity: skipped without reading
  const values = new Map<number, number>();
  for (const f of def.fields) {
    const v = readValue(view, at + f.offset, f, def.littleEndian);
    if (v !== undefined) values.set(f.num, v);
  }
  const timestamp = values.get(FIELD_TIMESTAMP) ?? compressedTimestamp;
  if (def.global === MESG_SESSION) {
    out.sessions.push({
      startTime: values.get(2),
      sport: values.get(5),
      totalElapsedTimeMs: values.get(7),
      totalTimerTimeMs: values.get(8),
      totalCalories: values.get(11),
      timestamp,
    });
  } else {
    out.activities.push({ timestamp, localTimestamp: values.get(5) });
  }
}

/**
 * FIT `sport` enum (FIT profile, type "sport"), spelled like Garmin's SDK spells it, so stored
 * values stay the same as before. Protocol data, checked against the SDK profile in a test.
 */
export const FIT_SPORTS: Readonly<Record<number, string>> = {
  0: 'generic',
  1: 'running',
  2: 'cycling',
  3: 'transition',
  4: 'fitnessEquipment',
  5: 'swimming',
  6: 'basketball',
  7: 'soccer',
  8: 'tennis',
  9: 'americanFootball',
  10: 'training',
  11: 'walking',
  12: 'crossCountrySkiing',
  13: 'alpineSkiing',
  14: 'snowboarding',
  15: 'rowing',
  16: 'mountaineering',
  17: 'hiking',
  18: 'multisport',
  19: 'paddling',
  20: 'flying',
  21: 'eBiking',
  22: 'motorcycling',
  23: 'boating',
  24: 'driving',
  25: 'golf',
  26: 'hangGliding',
  27: 'horsebackRiding',
  28: 'hunting',
  29: 'fishing',
  30: 'inlineSkating',
  31: 'rockClimbing',
  32: 'sailing',
  33: 'iceSkating',
  34: 'skyDiving',
  35: 'snowshoeing',
  36: 'snowmobiling',
  37: 'standUpPaddleboarding',
  38: 'surfing',
  39: 'wakeboarding',
  40: 'waterSkiing',
  41: 'kayaking',
  42: 'rafting',
  43: 'windsurfing',
  44: 'kitesurfing',
  45: 'tactical',
  46: 'jumpmaster',
  47: 'boxing',
  48: 'floorClimbing',
  49: 'baseball',
  53: 'diving',
  56: 'shooting',
  58: 'winterSport',
  59: 'grinding',
  62: 'hiit',
  63: 'videoGaming',
  64: 'racket',
  65: 'wheelchairPushWalk',
  66: 'wheelchairPushRun',
  67: 'meditation',
  68: 'paraSport',
  69: 'discGolf',
  70: 'teamSport',
  71: 'cricket',
  72: 'rugby',
  73: 'hockey',
  74: 'lacrosse',
  75: 'volleyball',
  76: 'waterTubing',
  77: 'wakesurfing',
  78: 'waterSport',
  79: 'archery',
  80: 'mixedMartialArts',
  81: 'motorSports',
  82: 'snorkeling',
  83: 'dance',
  84: 'jumpRope',
  85: 'poolApnea',
  86: 'mobility',
  87: 'geocaching',
  88: 'canoeing',
};
