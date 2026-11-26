import { cameraProblemOf, nativeDetector } from './scanner';

describe('cameraProblemOf', () => {
  it('maps getUserMedia errors', () => {
    expect(cameraProblemOf(new DOMException('x', 'NotAllowedError'))).toBe('denied');
    expect(cameraProblemOf(new DOMException('x', 'NotFoundError'))).toBe('noCamera');
    expect(cameraProblemOf(new DOMException('x', 'NotReadableError'))).toBe('busy');
    expect(cameraProblemOf(new Error('?'))).toBe('failed');
  });
});

describe('nativeDetector', () => {
  it('is null without BarcodeDetector (→ zxing fallback)', async () => {
    expect(await nativeDetector({})).toBeNull();
  });

  it('asks only for the formats the browser supports, and needs EAN-13', async () => {
    const made: string[][] = [];
    class FakeDetector {
      static getSupportedFormats = async () => ['qr_code', 'ean_13', 'ean_8'];
      constructor(opts: { formats: string[] }) {
        made.push(opts.formats);
      }
      async detect() {
        return [];
      }
    }
    expect(await nativeDetector({ BarcodeDetector: FakeDetector })).not.toBeNull();
    expect(made).toEqual([['ean_13', 'ean_8']]);

    class QrOnly extends FakeDetector {
      static override getSupportedFormats = async () => ['qr_code'];
    }
    expect(await nativeDetector({ BarcodeDetector: QrOnly })).toBeNull();
  });
});
