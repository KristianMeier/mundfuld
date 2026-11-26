import { crc32, deflateSync, inflateSync } from 'node:zlib';

/**
 * Keeps the top `height` rows of a non-interlaced PNG (evals only – no image library needed).
 * Works because PNG row filters only refer to the row above, so the first N filtered rows of the
 * decompressed IDAT stream are a valid image on their own. Used to cut the Windows
 * "Klippeværktøj" toast off the bottom of one test photo.
 */
export function cropPngTop(png: Buffer, height: number): Buffer {
  const sig = png.subarray(0, 8);
  let at = 8;
  let ihdr: Buffer | null = null;
  const idat: Buffer[] = [];
  while (at + 8 <= png.length) {
    const len = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') ihdr = Buffer.from(data);
    if (type === 'IDAT') idat.push(data);
    at += 12 + len;
  }
  if (!ihdr) throw new Error('Not a PNG');
  const width = ihdr.readUInt32BE(0);
  const depth = ihdr[8] ?? 0;
  const colorType = ihdr[9] ?? 0;
  const interlace = ihdr[12] ?? 0;
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType as 0 | 2 | 4 | 6];
  if (depth !== 8 || !channels || interlace !== 0) {
    throw new Error('Only 8-bit, non-interlaced grey/RGB(A) PNGs are supported');
  }
  if (height >= ihdr.readUInt32BE(4)) return png;
  const rows = inflateSync(Buffer.concat(idat)).subarray(0, height * (1 + width * channels));
  ihdr.writeUInt32BE(height, 4);
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
    return Buffer.concat([head, data, crc]);
  };
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
