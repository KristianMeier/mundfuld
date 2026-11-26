import { describe, expect, it } from 'vitest';
import { fakeJpeg, fakePng, fakeWebp } from '../../test/images.js';
import { detectImageType, imageSize } from './image.js';

describe('detectImageType (magic bytes)', () => {
  it('recognises JPEG, PNG and WebP', () => {
    expect(detectImageType(fakeJpeg())).toBe('image/jpeg');
    expect(detectImageType(fakePng())).toBe('image/png');
    expect(detectImageType(fakeWebp())).toBe('image/webp');
  });

  it('rejects everything else', () => {
    expect(detectImageType(Buffer.from('GIF89a and some more bytes'))).toBeNull();
    expect(detectImageType(Buffer.from('%PDF-1.7 not an image at all'))).toBeNull();
    // HEIC (iPhone original): ISO BMFF 'ftypheic' – the browser converts it to JPEG first.
    expect(detectImageType(Buffer.from('\0\0\0\x18ftypheic\0\0\0\0', 'latin1'))).toBeNull();
    expect(detectImageType(Buffer.from([0xff, 0xd8]))).toBeNull();
  });
});

describe('imageSize', () => {
  it('reads the pixel size from the header', () => {
    expect(imageSize(fakeJpeg(1568, 1176), 'image/jpeg')).toEqual({ width: 1568, height: 1176 });
    expect(imageSize(fakePng(883, 707), 'image/png')).toEqual({ width: 883, height: 707 });
    expect(imageSize(fakeWebp(1200, 900), 'image/webp')).toEqual({ width: 1200, height: 900 });
  });

  it('returns null when a JPEG has no frame header', () => {
    const noSof = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xd9]), Buffer.alloc(20)]);
    expect(imageSize(noSof, 'image/jpeg')).toBeNull();
  });
});
