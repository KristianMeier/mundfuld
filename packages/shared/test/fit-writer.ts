/**
 * TEST-ONLY: a tiny FIT file writer (no dependencies, not part of any bundle). Used by the
 * shared cross-check test (which also decodes its output with Garmin's SDK) and by the mobile
 * jest tests, so the app needs no FIT SDK at all.
 */

export type FitField = [num: number, size: number, baseType: number];

export const FIT_EPOCH_S = 631_065_600;
export const BASE = { ENUM: 0x00, UINT16: 0x84, SINT32: 0x85, UINT32: 0x86 } as const;

/** Seconds since the FIT epoch for an ISO time. */
export const fitTime = (iso: string) => Date.parse(iso) / 1000 - FIT_EPOCH_S;

const CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401,
  0x5000, 0x9c01, 0x8801, 0x4400,
];

function crc16(bytes: Uint8Array, end: number): number {
  let crc = 0;
  for (let i = 0; i < end; i++) {
    const b = bytes[i] ?? 0;
    for (const nibble of [b & 0xf, (b >> 4) & 0xf]) {
      const tmp = CRC_TABLE[crc & 0xf] ?? 0;
      crc = ((crc >> 4) & 0x0fff) ^ tmp ^ (CRC_TABLE[nibble] ?? 0);
    }
  }
  return crc;
}

export class FitWriter {
  private readonly parts: number[] = [];
  private readonly defs = new Map<number, { fields: FitField[]; big: boolean; devSize: number }>();

  define(
    local: number,
    global: number,
    fields: FitField[],
    opts: { big?: boolean; dev?: FitField[] } = {},
  ): this {
    const big = opts.big ?? false;
    this.parts.push(0x40 | (opts.dev ? 0x20 : 0) | local, 0, big ? 1 : 0);
    this.parts.push(...this.u(global, 2, big), fields.length);
    for (const f of fields) this.parts.push(...f);
    let devSize = 0;
    if (opts.dev) {
      this.parts.push(opts.dev.length);
      for (const d of opts.dev) {
        this.parts.push(...d);
        devSize += d[1];
      }
    }
    this.defs.set(local, { fields, big, devSize });
    return this;
  }

  /** A data message; `compressed` = 5-bit time offset for a compressed-timestamp header. */
  data(local: number, values: number[], compressed?: number): this {
    const def = this.defs.get(local);
    if (!def) throw new Error('no definition');
    this.parts.push(compressed === undefined ? local : 0x80 | (local << 5) | (compressed & 0x1f));
    def.fields.forEach((f, i) => this.parts.push(...this.u(values[i] ?? 0, f[1], def.big)));
    for (let i = 0; i < def.devSize; i++) this.parts.push(0xab);
    return this;
  }

  file(headerSize: 12 | 14 = 14): Uint8Array {
    const body = Uint8Array.from(this.parts);
    const out = new Uint8Array(headerSize + body.length + 2);
    const view = new DataView(out.buffer);
    out[0] = headerSize;
    out[1] = 0x20;
    view.setUint16(2, 2132, true);
    view.setUint32(4, body.length, true);
    out.set([0x2e, 0x46, 0x49, 0x54], 8);
    if (headerSize === 14) view.setUint16(12, crc16(out, 12), true);
    out.set(body, headerSize);
    view.setUint16(headerSize + body.length, crc16(out, headerSize + body.length), true);
    return out;
  }

  private u(v: number, size: number, big: boolean): number[] {
    const bytes: number[] = [];
    for (let i = 0; i < size; i++) bytes.push(Math.floor(v / 2 ** (8 * i)) & 0xff);
    return big ? bytes.reverse() : bytes;
  }
}

/**
 * The run from run-gps.fit, written with FitWriter: 2026-11-22 07:30 UTC, watch at UTC+1,
 * 2712 s timer time, 512 kcal, plus a GPS/heart-rate record that must never leave the parser.
 */
export function runFitBytes(): Uint8Array {
  const { ENUM, UINT16, UINT32, SINT32 } = BASE;
  const start = fitTime('2026-11-22T07:30:00Z');
  const end = start + 2800;
  return new FitWriter()
    .define(0, 0, [[0, 1, ENUM]])
    .data(0, [4])
    .define(1, 20, [
      [253, 4, UINT32],
      [0, 4, SINT32],
      [1, 4, SINT32],
      [3, 1, 0x02],
    ])
    .data(1, [start, 664_000_000, 149_000_000, 120])
    .define(2, 18, [
      [253, 4, UINT32],
      [2, 4, UINT32],
      [5, 1, ENUM],
      [7, 4, UINT32],
      [8, 4, UINT32],
      [11, 2, UINT16],
    ])
    .data(2, [end, start, 1, 2_800_000, 2_712_000, 512])
    .define(3, 34, [
      [253, 4, UINT32],
      [5, 4, UINT32],
    ])
    .data(3, [end, end + 3600])
    .file();
}

/** What the parser returns for runFitBytes() (and for run-gps.fit). */
export const RUN_SUMMARY = {
  date: '2026-11-22',
  startedAt: '2026-11-22T07:30:00.000Z',
  sport: 'running',
  durationS: 2712,
  kcal: 512,
};
