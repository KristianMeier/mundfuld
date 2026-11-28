import { parseActivityFile } from '@mundfuld/shared/fit';
import { RUN_SUMMARY, runFitBytes } from '@/test-utils/fit';
import { Utf8Decoder, ensureTextDecoder } from './text-decoder';

describe('Utf8Decoder (TextDecoder fallback for Hermes)', () => {
  const native = new TextDecoder('utf-8', { fatal: false, ignoreBOM: true });

  it.each(['Løb i Fælledparken', 'Æblegrød – 100 % 🍎', '', 'ascii only', '中文'])(
    'decodes %j like TextDecoder',
    (text) => {
      const bytes = new TextEncoder().encode(text);
      expect(new Utf8Decoder().decode(bytes)).toBe(native.decode(bytes));
      expect(new Utf8Decoder().decode(bytes.buffer)).toBe(text);
    },
  );

  it('replaces invalid sequences like TextDecoder (fatal: false)', () => {
    for (const bytes of [
      [0xff, 0x41],
      [0xc3],
      [0xe2, 0x82],
      [0xed, 0xa0, 0x80],
      [0xc0, 0xaf],
      [0x41, 0x80, 0x42],
    ]) {
      const b = new Uint8Array(bytes);
      expect(new Utf8Decoder().decode(b)).toBe(native.decode(b));
    }
  });

  it('lets the FIT parser run without a global TextDecoder (as on Hermes)', () => {
    const original = globalThis.TextDecoder;
    const bytes = runFitBytes();
    try {
      // Simulate a runtime without TextDecoder, then install the fallback.
      (globalThis as { TextDecoder?: unknown }).TextDecoder = undefined;
      ensureTextDecoder();
      expect(globalThis.TextDecoder).toBe(Utf8Decoder);
      expect(parseActivityFile(bytes)).toEqual([RUN_SUMMARY]);
    } finally {
      globalThis.TextDecoder = original;
    }
  });

  it('keeps a native TextDecoder', () => {
    ensureTextDecoder();
    expect(globalThis.TextDecoder).not.toBe(Utf8Decoder);
  });
});
