import { IMAGE_MAX_BYTES } from '@mundfuld/shared';
import { fakePhotoFile, installFakeCanvas } from './fake-image.testing';
import { CompressError, compressImage, fitWithin } from './image-compress';

describe('fitWithin', () => {
  it('scales the longest side down to 1568 px and keeps the aspect ratio', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 1568, height: 1176 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1176, height: 1568 });
  });

  it('never upscales small images', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe('compressImage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('decodes with EXIF orientation, draws at ≤ 1568 px and re-encodes as JPEG 0.8', async () => {
    const calls = installFakeCanvas({ width: 3024, height: 4032 });
    const out = await compressImage(fakePhotoFile());
    expect(calls.bitmapOptions).toEqual([{ imageOrientation: 'from-image' }]);
    expect(calls.drawn).toEqual([{ width: 1176, height: 1568 }]);
    expect(calls.types).toEqual(['image/jpeg']);
    expect(calls.quality).toEqual([0.8]);
    // A canvas export carries no EXIF/GPS: the result is a fresh JPEG blob.
    expect(out.blob.type).toBe('image/jpeg');
    expect(out).toMatchObject({ width: 1176, height: 1568 });
    expect(calls.closed).toBe(1);
  });

  it('rejects a result over 4 MB', async () => {
    installFakeCanvas({ outputBytes: IMAGE_MAX_BYTES + 1 });
    await expect(compressImage(fakePhotoFile())).rejects.toEqual(new CompressError('tooBig'));
  });

  it('falls back to <img> when createImageBitmap is missing or fails', async () => {
    const calls = installFakeCanvas({ bitmap: false });
    class FakeImage {
      naturalWidth = 2000;
      naturalHeight = 1000;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_url: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', FakeImage);
    const out = await compressImage(fakePhotoFile());
    expect(out).toMatchObject({ width: 1568, height: 784 });
    expect(calls.revoked).toHaveLength(1);
  });

  it('an image the browser cannot decode → unreadable', async () => {
    installFakeCanvas({ decodeFails: true });
    class BrokenImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_url: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', BrokenImage);
    await expect(compressImage(fakePhotoFile())).rejects.toEqual(new CompressError('unreadable'));
  });

  it('no 2D canvas → failed', async () => {
    installFakeCanvas({ noContext: true });
    await expect(compressImage(fakePhotoFile())).rejects.toEqual(new CompressError('failed'));
  });
});
