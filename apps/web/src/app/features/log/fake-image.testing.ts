/**
 * Test doubles for createImageBitmap, canvas and object URLs (jsdom has none of them working).
 * Only imported by specs.
 */
import { vi } from 'vitest';

export type FakeCanvasCalls = {
  bitmapOptions: unknown[];
  drawn: { width: number; height: number }[];
  quality: (number | undefined)[];
  types: (string | undefined)[];
  closed: number;
  revoked: string[];
};

/**
 * Decoding gives `width × height` (as if EXIF orientation was applied); toBlob returns a JPEG
 * blob of `outputBytes`. Set `bitmap` to false to simulate a browser without createImageBitmap,
 * or `decodeFails` for an unreadable file.
 */
export function installFakeCanvas(
  opts: {
    width?: number;
    height?: number;
    outputBytes?: number;
    bitmap?: boolean;
    decodeFails?: boolean;
    noContext?: boolean;
  } = {},
): FakeCanvasCalls {
  const { width = 4032, height = 3024, outputBytes = 300_000 } = opts;
  const calls: FakeCanvasCalls = {
    bitmapOptions: [],
    drawn: [],
    quality: [],
    types: [],
    closed: 0,
    revoked: [],
  };
  if (opts.bitmap === false) {
    vi.stubGlobal('createImageBitmap', undefined);
  } else {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn((_file: Blob, options?: unknown) => {
        calls.bitmapOptions.push(options);
        if (opts.decodeFails) return Promise.reject(new DOMException('bad', 'InvalidStateError'));
        return Promise.resolve({ width, height, close: () => calls.closed++ });
      }),
    );
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    if (opts.noContext) return null;
    // compressImage sizes the canvas before asking for the context.
    const size = { width: this.width, height: this.height };
    return {
      fillStyle: '',
      imageSmoothingQuality: 'low',
      fillRect: () => undefined,
      drawImage: () => calls.drawn.push(size),
    } as unknown as CanvasRenderingContext2D;
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    cb: BlobCallback,
    type?: string,
    quality?: number,
  ) {
    calls.types.push(type);
    calls.quality.push(quality);
    cb(new Blob([new Uint8Array(outputBytes)], { type: type ?? 'image/png' }));
  });
  let n = 0;
  Object.assign(URL, {
    createObjectURL: () => `blob:preview-${++n}`,
    revokeObjectURL: (url: string) => calls.revoked.push(url),
  });
  return calls;
}

/** A picked "photo" (the bytes don't matter: decoding is faked). */
export function fakePhotoFile(name = 'IMG_0001.HEIC'): File {
  return new File([new Uint8Array(2_500_000)], name, { type: 'image/heic' });
}
