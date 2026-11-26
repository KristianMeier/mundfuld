/**
 * Audio upload checks (SPEC.md 11: file type by magic bytes, not only the MIME type).
 * The audio is only held in memory for the Scribe call and never stored.
 */

export type AudioKind = 'webm' | 'ogg' | 'mp4' | 'wav' | 'mpeg';

/** MIME type we pass on to Scribe for each detected container. */
export const AUDIO_MIME: Record<AudioKind, string> = {
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  mp4: 'audio/mp4',
  wav: 'audio/wav',
  mpeg: 'audio/mpeg',
};

const ascii = (buf: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...buf.subarray(start, end));

/** Detects the container from the first bytes. Returns null for anything else. */
export function detectAudioKind(buf: Uint8Array): AudioKind | null {
  if (buf.length < 12) return null;
  // EBML header (WebM/Matroska): 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'webm';
  if (ascii(buf, 0, 4) === 'OggS') return 'ogg';
  // ISO base media (mp4/m4a/3gp): size(4) + 'ftyp'
  if (ascii(buf, 4, 8) === 'ftyp') return 'mp4';
  if (ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 12) === 'WAVE') return 'wav';
  // MP3: ID3 tag, or an MPEG audio frame sync (11 set bits) with a valid layer.
  if (ascii(buf, 0, 3) === 'ID3') return 'mpeg';
  if (buf[0] === 0xff && ((buf[1] ?? 0) & 0xe0) === 0xe0 && ((buf[1] ?? 0) & 0x06) !== 0) {
    return 'mpeg';
  }
  return null;
}

function u32(buf: Uint8Array, at: number): number {
  return (
    (((buf[at] ?? 0) << 24) |
      ((buf[at + 1] ?? 0) << 16) |
      ((buf[at + 2] ?? 0) << 8) |
      (buf[at + 3] ?? 0)) >>>
    0
  );
}

function u32le(buf: Uint8Array, at: number): number {
  return (
    ((buf[at] ?? 0) |
      ((buf[at + 1] ?? 0) << 8) |
      ((buf[at + 2] ?? 0) << 16) |
      ((buf[at + 3] ?? 0) << 24)) >>>
    0
  );
}

/** Finds a child box by type inside [start, end) of an ISO BMFF buffer. */
function findBox(buf: Uint8Array, start: number, end: number, type: string) {
  let at = start;
  while (at + 8 <= end) {
    let size = u32(buf, at);
    let header = 8;
    if (size === 1) {
      // 64-bit size; audio files this small never need the high word.
      size = u32(buf, at + 12) + u32(buf, at + 8) * 2 ** 32;
      header = 16;
    } else if (size === 0) {
      size = end - at;
    }
    if (size < header) return null;
    if (ascii(buf, at + 4, at + 8) === type) {
      return { start: at + header, end: Math.min(at + size, end) };
    }
    at += size;
  }
  return null;
}

/** Duration from the mp4 'moov/mvhd' box, or null (missing or 0, e.g. fragmented recordings). */
function mp4Duration(buf: Uint8Array): number | null {
  const moov = findBox(buf, 0, buf.length, 'moov');
  if (!moov) return null;
  const mvhd = findBox(buf, moov.start, moov.end, 'mvhd');
  if (!mvhd) return null;
  const version = buf[mvhd.start];
  let timescale: number;
  let duration: number;
  if (version === 1) {
    timescale = u32(buf, mvhd.start + 20);
    duration = u32(buf, mvhd.start + 24) * 2 ** 32 + u32(buf, mvhd.start + 28);
  } else {
    timescale = u32(buf, mvhd.start + 12);
    duration = u32(buf, mvhd.start + 16);
  }
  if (!timescale || !duration || duration === 0xffffffff) return null;
  return duration / timescale;
}

/** Duration of a PCM WAV: data chunk size / byte rate. */
function wavDuration(buf: Uint8Array): number | null {
  let at = 12;
  let byteRate = 0;
  while (at + 8 <= buf.length) {
    const id = ascii(buf, at, at + 4);
    const size = u32le(buf, at + 4);
    if (id === 'fmt ') byteRate = u32le(buf, at + 16);
    if (id === 'data') return byteRate ? size / byteRate : null;
    at += 8 + size + (size % 2);
  }
  return null;
}

/**
 * Best-effort duration in seconds from the container header (mp4/m4a and wav). WebM, Ogg and
 * MP3 recordings carry no reliable duration up front, so for them Scribe's
 * audio_duration_secs is checked after the call.
 */
export function audioDurationSeconds(buf: Uint8Array, kind: AudioKind): number | null {
  if (kind === 'mp4') return mp4Duration(buf);
  if (kind === 'wav') return wavDuration(buf);
  return null;
}
