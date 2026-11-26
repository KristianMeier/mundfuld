/** Tiny synthetic audio containers for tests (headers only; no real sound). */

const bytes = (...parts: (number[] | string | Uint8Array)[]) =>
  Buffer.concat(
    parts.map((p) =>
      typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p as ArrayLike<number>),
    ),
  );

const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const le16 = (n: number) => [n & 255, (n >>> 8) & 255];
const zeros = (n: number) => new Array<number>(n).fill(0);

/** EBML header as MediaRecorder writes it (Chrome/Firefox webm/opus). */
export function fakeWebm(size = 256): Buffer {
  return bytes([0x1a, 0x45, 0xdf, 0xa3], zeros(size - 4));
}

export function fakeOgg(size = 256): Buffer {
  return bytes('OggS', zeros(size - 4));
}

export function fakeMp3(): Buffer {
  return bytes('ID3', [4, 0, 0], zeros(250));
}

/** ftyp + moov/mvhd (version 0) with the given duration (Safari mp4 / iPhone m4a). */
export function fakeMp4(seconds: number): Buffer {
  const timescale = 1000;
  const mvhdBody = bytes(
    [0, 0, 0, 0],
    be32(0),
    be32(0),
    be32(timescale),
    be32(seconds * timescale),
    zeros(80),
  );
  const mvhd = bytes(be32(8 + mvhdBody.length), 'mvhd', mvhdBody);
  const moov = bytes(be32(8 + mvhd.length), 'moov', mvhd);
  const ftyp = bytes(be32(20), 'ftyp', 'M4A ', be32(0), 'isom');
  return bytes(ftyp, moov, zeros(64));
}

/** 16 kHz mono 16-bit PCM WAV header for `seconds` (data is not filled in). */
export function fakeWav(seconds: number): Buffer {
  const byteRate = 16000 * 2;
  const dataSize = seconds * byteRate;
  const fmt = bytes(
    'fmt ',
    le32(16),
    le16(1),
    le16(1),
    le32(16000),
    le32(byteRate),
    le16(2),
    le16(16),
  );
  return bytes('RIFF', le32(36 + dataSize), 'WAVE', fmt, 'data', le32(dataSize), zeros(32));
}
