import { IMAGE_JPEG_QUALITY, IMAGE_MAX_BYTES, IMAGE_MAX_EDGE } from '@mundfuld/shared';

/**
 * Photo preparation in the browser (SPEC.md F4 "Billede"): scale to at most 1568 px on the
 * longest side and re-encode as JPEG ~0.8 by drawing on a canvas. Drawing on a canvas drops
 * every metadata block, so EXIF (GPS position, camera, time) never leaves the phone. The EXIF
 * orientation is applied while decoding (createImageBitmap imageOrientation 'from-image', or
 * the <img> fallback, which browsers orient by default), so the pixels are upright.
 */

export type CompressedImage = { blob: Blob; width: number; height: number };
export type CompressProblem = 'unreadable' | 'tooBig' | 'failed';

export class CompressError extends Error {
  constructor(readonly problem: CompressProblem) {
    super(problem);
  }
}

/** The size that fits within maxEdge on the longest side (never upscales). */
export function fitWithin(
  width: number,
  height: number,
  maxEdge = IMAGE_MAX_EDGE,
): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

type Decoded = { source: CanvasImageSource; width: number; height: number; close: () => void };

async function decodeWithBitmap(file: Blob): Promise<Decoded> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  return {
    source: bitmap,
    width: bitmap.width,
    height: bitmap.height,
    close: () => bitmap.close(),
  };
}

/** Fallback for browsers without createImageBitmap options (older Safari). */
function decodeWithImg(file: Blob): Promise<Decoded> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () =>
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        close: () => URL.revokeObjectURL(url),
      });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode failed'));
    };
    img.src = url;
  });
}

async function decode(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await decodeWithBitmap(file);
    } catch {
      // Some browsers reject the options object or the format; try an <img> instead.
    }
  }
  return decodeWithImg(file);
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

/**
 * Scales and re-encodes a photo for POST /api/log/parse. Throws CompressError: 'unreadable'
 * (not an image the browser can decode, e.g. HEIC outside Safari), 'tooBig' (still over 4 MB),
 * 'failed' (canvas not available).
 */
export async function compressImage(file: Blob): Promise<CompressedImage> {
  let decoded: Decoded;
  try {
    decoded = await decode(file);
  } catch {
    throw new CompressError('unreadable');
  }
  try {
    if (!decoded.width || !decoded.height) throw new CompressError('unreadable');
    const { width, height } = fitWithin(decoded.width, decoded.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new CompressError('failed');
    // JPEG has no transparency: paint white under transparent PNGs instead of black.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.source, 0, 0, width, height);
    const blob = await toJpeg(canvas, IMAGE_JPEG_QUALITY);
    // Free the canvas memory right away (iOS Safari has a low total canvas budget).
    canvas.width = 0;
    canvas.height = 0;
    if (!blob) throw new CompressError('failed');
    if (blob.size > IMAGE_MAX_BYTES) throw new CompressError('tooBig');
    return { blob, width, height };
  } finally {
    decoded.close();
  }
}
