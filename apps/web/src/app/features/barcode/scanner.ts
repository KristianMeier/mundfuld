import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { normalizeBarcode } from '@mundfuld/shared';
// Type only: the library itself is lazy-loaded below, so it stays out of the main bundle.
import type { DecodeHintType } from '@zxing/library';

/** Formats we scan (SPEC.md F7). Names as in the Barcode Detection API. */
export const SCAN_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'] as const;

/** Why the camera could not start. */
export type CameraProblem = 'unsupported' | 'denied' | 'noCamera' | 'busy' | 'failed';
export type ScannerState = 'idle' | 'requesting' | 'scanning';

export function cameraProblemOf(err: unknown): CameraProblem {
  const name = err instanceof Error || err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'noCamera';
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy';
  return 'failed';
}

/** Minimal shape of the Barcode Detection API (not in TypeScript's DOM lib yet). */
type DetectedBarcode = { rawValue: string };
type NativeDetector = { detect(source: HTMLVideoElement): Promise<DetectedBarcode[]> };
type NativeDetectorCtor = {
  new (opts: { formats: readonly string[] }): NativeDetector;
  getSupportedFormats?: () => Promise<string[]>;
};

/** The native BarcodeDetector when it supports EAN-13, else null (→ @zxing/browser fallback). */
export async function nativeDetector(win: unknown = globalThis): Promise<NativeDetector | null> {
  const Ctor = (win as { BarcodeDetector?: NativeDetectorCtor }).BarcodeDetector;
  if (!Ctor) return null;
  try {
    const supported = (await Ctor.getSupportedFormats?.()) ?? [...SCAN_FORMATS];
    const formats = SCAN_FORMATS.filter((f) => supported.includes(f));
    return formats.includes('ean_13') ? new Ctor({ formats }) : null;
  } catch {
    return null;
  }
}

/** How often the native detector looks at a frame. */
const DETECT_EVERY_MS = 250;

/**
 * Camera barcode scanning: BarcodeDetector where available (Chrome on Android, Safari 17+ …),
 * otherwise @zxing/browser, which is lazy-loaded so it is not in the main bundle.
 * Only a valid EAN/UPC (check digit) is reported. Provide it in the component that scans: the
 * camera is released when that is destroyed.
 */
@Injectable()
export class BarcodeScanner {
  readonly state = signal<ScannerState>('idle');
  readonly problem = signal<CameraProblem | null>(null);

  private stream: MediaStream | null = null;
  private stopDecoding: (() => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** Asks for the camera (only ever called from a tap) and starts scanning into `video`. */
  async start(video: HTMLVideoElement, onCode: (code: string) => void): Promise<void> {
    this.stop();
    this.problem.set(null);
    const media = globalThis.navigator?.mediaDevices;
    if (!media?.getUserMedia) {
      this.problem.set('unsupported');
      return;
    }
    this.state.set('requesting');
    try {
      this.stream = await media.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
    } catch (err) {
      this.state.set('idle');
      this.problem.set(cameraProblemOf(err));
      return;
    }
    video.srcObject = this.stream;
    video.setAttribute('playsinline', '');
    video.muted = true;
    try {
      await video.play();
    } catch {
      // Autoplay rules: the stream is attached; decoding still works on most browsers.
    }
    this.state.set('scanning');

    let done = false;
    const found = (raw: string) => {
      const code = normalizeBarcode(raw);
      if (!code || done) return;
      done = true;
      this.stop();
      onCode(code);
    };

    const native = await nativeDetector();
    if (native) {
      const tick = async () => {
        if (done || this.state() !== 'scanning') return;
        try {
          const hits = await native.detect(video);
          for (const h of hits) found(h.rawValue);
        } catch {
          // A frame that can't be read yet (video not ready) – try the next one.
        }
        if (!done) this.timer = setTimeout(() => void tick(), DETECT_EVERY_MS);
      };
      void tick();
      return;
    }

    try {
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType: Hint }] =
        await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
      const hints = new Map<DecodeHintType, unknown>([
        [
          Hint.POSSIBLE_FORMATS,
          [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E],
        ],
      ]);
      const reader = new BrowserMultiFormatReader(hints);
      if (done || !this.stream) return;
      const controls = await reader.decodeFromVideoElement(video, (result) => {
        if (result) found(result.getText());
      });
      if (done) controls.stop();
      else this.stopDecoding = () => controls.stop();
    } catch {
      this.stop();
      this.problem.set('failed');
    }
  }

  stop(): void {
    clearTimeout(this.timer);
    this.stopDecoding?.();
    this.stopDecoding = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.state.set('idle');
  }
}
