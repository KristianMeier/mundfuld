/** Tiny synthetic image headers for tests (no real pixels; Claude is always faked). */

const be16 = (n: number) => [(n >>> 8) & 255, n & 255];
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const le24 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255];
const pad = (buf: Buffer, size: number) =>
  buf.length >= size ? buf : Buffer.concat([buf, Buffer.alloc(size - buf.length)]);

/** SOI + APP0 (JFIF) + SOF0 with the given size, as a browser canvas writes it. */
export function fakeJpeg(width = 1568, height = 1176, size = 512): Buffer {
  const app0 = [0xff, 0xe0, ...be16(16), ...Buffer.from('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const sof0 = [0xff, 0xc0, ...be16(17), 8, ...be16(height), ...be16(width), 3];
  return pad(Buffer.from([0xff, 0xd8, ...app0, ...sof0, ...new Array<number>(9).fill(0)]), size);
}

export function fakePng(width = 800, height = 600, size = 256): Buffer {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const ihdr = [
    ...be32(13),
    ...Buffer.from('IHDR'),
    ...be32(width),
    ...be32(height),
    8,
    6,
    0,
    0,
    0,
  ];
  return pad(Buffer.from([...sig, ...ihdr]), size);
}

/** Extended WebP (VP8X) with the canvas size. */
export function fakeWebp(width = 1200, height = 900, size = 256): Buffer {
  const body = [
    ...Buffer.from('WEBP'),
    ...Buffer.from('VP8X'),
    ...le32(10),
    0,
    0,
    0,
    0,
    ...le24(width - 1),
    ...le24(height - 1),
  ];
  return pad(Buffer.from([...Buffer.from('RIFF'), ...le32(size - 8), ...body]), size);
}
