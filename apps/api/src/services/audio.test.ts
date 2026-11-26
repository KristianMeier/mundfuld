import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fakeMp3, fakeMp4, fakeOgg, fakeWav, fakeWebm } from '../../test/audio.js';
import { audioDurationSeconds, detectAudioKind } from './audio.js';

describe('detectAudioKind (magic bytes)', () => {
  it('recognises webm, ogg, mp4/m4a, wav and mp3', () => {
    expect(detectAudioKind(fakeWebm())).toBe('webm');
    expect(detectAudioKind(fakeOgg())).toBe('ogg');
    expect(detectAudioKind(fakeMp4(5))).toBe('mp4');
    expect(detectAudioKind(fakeWav(1))).toBe('wav');
    expect(detectAudioKind(fakeMp3())).toBe('mpeg');
    // MPEG frame sync without an ID3 tag
    expect(detectAudioKind(Buffer.from([0xff, 0xfb, 0x90, 0x64, ...new Array(20).fill(0)]))).toBe(
      'mpeg',
    );
  });

  it('rejects other files, whatever their name or MIME type says', () => {
    expect(detectAudioKind(Buffer.from('%PDF-1.7 not audio at all'))).toBeNull();
    expect(
      detectAudioKind(Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0])),
    ).toBeNull(); // PNG
    expect(detectAudioKind(Buffer.from('RIFF\0\0\0\0AVI LIST'))).toBeNull();
    expect(detectAudioKind(Buffer.from([0x1a, 0x45]))).toBeNull(); // too short
  });
});

describe('audioDurationSeconds', () => {
  it('reads mp4 mvhd and wav headers', () => {
    expect(audioDurationSeconds(fakeMp4(12), 'mp4')).toBe(12);
    expect(audioDurationSeconds(fakeWav(3), 'wav')).toBe(3);
  });

  it('returns null where the container has no reliable duration up front', () => {
    expect(audioDurationSeconds(fakeWebm(), 'webm')).toBeNull();
    expect(audioDurationSeconds(fakeOgg(), 'ogg')).toBeNull();
    expect(audioDurationSeconds(Buffer.from('....ftypM4A '), 'mp4')).toBeNull();
  });

  it('reads a real iPhone voice memo (pictures-and-voice/voice-notes/2.m4a)', () => {
    const buf = readFileSync(
      fileURLToPath(new URL('../../../../pictures-and-voice/voice-notes/2.m4a', import.meta.url)),
    );
    expect(detectAudioKind(buf)).toBe('mp4');
    const seconds = audioDurationSeconds(buf, 'mp4');
    expect(seconds).toBeGreaterThan(1);
    expect(seconds).toBeLessThan(60);
  });
});
