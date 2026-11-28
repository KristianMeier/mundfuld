/**
 * Garmin's FIT SDK creates a `TextDecoder('utf-8')` for every stream (FIT strings are UTF-8).
 * Hermes may not provide TextDecoder (it has TextEncoder), so a small UTF-8 decoder is
 * installed when – and only when – the global is missing. It follows the WHATWG Encoding
 * Standard's UTF-8 decoder with replacement (like `new TextDecoder('utf-8', { fatal: false })`).
 */
export class Utf8Decoder {
  readonly encoding = 'utf-8';

  decode(input?: ArrayBuffer | ArrayBufferView): string {
    if (!input) return '';
    const bytes =
      input instanceof ArrayBuffer
        ? new Uint8Array(input)
        : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    const out: number[] = [];
    let chunks = '';
    const emit = (cp: number) => {
      out.push(cp);
      if (out.length >= 4096) {
        chunks += String.fromCodePoint(...out);
        out.length = 0;
      }
    };
    let needed = 0;
    let seen = 0;
    let cp = 0;
    let lower = 0x80;
    let upper = 0xbf;
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i] ?? 0;
      if (needed === 0) {
        if (b <= 0x7f) emit(b);
        else if (b >= 0xc2 && b <= 0xdf) {
          needed = 1;
          cp = b & 0x1f;
        } else if (b >= 0xe0 && b <= 0xef) {
          if (b === 0xe0) lower = 0xa0;
          if (b === 0xed) upper = 0x9f;
          needed = 2;
          cp = b & 0x0f;
        } else if (b >= 0xf0 && b <= 0xf4) {
          if (b === 0xf0) lower = 0x90;
          if (b === 0xf4) upper = 0x8f;
          needed = 3;
          cp = b & 0x07;
        } else emit(0xfffd);
        continue;
      }
      if (b < lower || b > upper) {
        // Broken sequence: one U+FFFD, then read this byte again as a new start.
        needed = seen = cp = 0;
        lower = 0x80;
        upper = 0xbf;
        emit(0xfffd);
        i--;
        continue;
      }
      lower = 0x80;
      upper = 0xbf;
      cp = (cp << 6) | (b & 0x3f);
      seen++;
      if (seen === needed) {
        emit(cp);
        needed = seen = cp = 0;
      }
    }
    if (needed > 0) emit(0xfffd);
    return chunks + String.fromCodePoint(...out);
  }
}

/** Installs Utf8Decoder as globalThis.TextDecoder if the runtime has none. */
export function ensureTextDecoder(): void {
  const g = globalThis as { TextDecoder?: unknown };
  if (typeof g.TextDecoder === 'undefined') g.TextDecoder = Utf8Decoder;
}
