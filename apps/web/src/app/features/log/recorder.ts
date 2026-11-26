import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { AUDIO_MAX_BYTES, AUDIO_MAX_SECONDS } from '@mundfuld/shared';

/**
 * Recording formats in order of preference (SPEC.md F4 "Tal"): webm/opus in Chrome, Firefox and
 * Android; mp4/AAC in Safari, which has no webm recording. The server checks the magic bytes, so
 * the extension only has to be plausible.
 */
export const RECORDING_TYPES = [
  { mimeType: 'audio/webm;codecs=opus', extension: 'webm' },
  { mimeType: 'audio/webm', extension: 'webm' },
  { mimeType: 'audio/mp4', extension: 'm4a' },
  { mimeType: 'audio/mp4;codecs=mp4a.40.2', extension: 'm4a' },
] as const;
export type RecordingType = (typeof RECORDING_TYPES)[number];

/** The first supported type, or null to let the browser choose its default. */
export function pickRecordingType(
  isTypeSupported: ((type: string) => boolean) | undefined,
): RecordingType | null {
  if (typeof isTypeSupported !== 'function') return null;
  for (const type of RECORDING_TYPES) {
    try {
      if (isTypeSupported(type.mimeType)) return type;
    } catch {
      // Some older browsers throw on unknown types; try the next one.
    }
  }
  return null;
}

/** File extension for the MIME type the recorder actually produced. */
export function extensionFor(mimeType: string): string {
  const m = mimeType.toLowerCase();
  if (m.includes('mp4') || m.includes('aac') || m.includes('m4a')) return 'm4a';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('wav')) return 'wav';
  return 'webm';
}

export type RecorderState = 'idle' | 'requesting' | 'recording' | 'stopping';
/** Why recording could not start. */
export type RecorderProblem = 'unsupported' | 'denied' | 'noMic' | 'busy' | 'failed';
export type Recording = { blob: Blob; filename: string; mimeType: string; seconds: number };
export type RecordingOutcome =
  { ok: true; recording: Recording } | { ok: false; reason: 'tooBig' | 'empty' | 'failed' };

/** How often the timer and level meter update (slower when the user prefers reduced motion). */
export const TICK_MS = { normal: 100, reducedMotion: 500 } as const;
/** If the recorder never fires `stop`, the microphone is released anyway after this long. */
const STOP_FALLBACK_MS = 3000;

type AudioContextCtor = new () => AudioContext;

/**
 * One microphone recording at a time (MediaRecorder + an AnalyserNode for the level meter).
 * Provide it in the component that records: it releases the microphone when that is destroyed,
 * so no browser "recording" indicator is left behind.
 */
@Injectable()
export class Recorder {
  private readonly _state = signal<RecorderState>('idle');
  private readonly _elapsed = signal(0);
  private readonly _level = signal(0);

  readonly state = this._state.asReadonly();
  /** Whole seconds recorded so far. */
  readonly elapsed = this._elapsed.asReadonly();
  /** Input level 0–1 for the meter. */
  readonly level = this._level.asReadonly();
  readonly maxSeconds = AUDIO_MAX_SECONDS;
  readonly reducedMotion = prefersReducedMotion();

  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private samples: Uint8Array<ArrayBuffer> | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private tick: ReturnType<typeof setInterval> | null = null;
  private autoStop: ReturnType<typeof setTimeout> | null = null;
  private stopFallback: ReturnType<typeof setTimeout> | null = null;
  private onDone: ((outcome: RecordingOutcome) => void) | null = null;
  /** Bumped by dispose(), so a permission prompt answered after leaving the page is dropped. */
  private generation = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.dispose());
  }

  /** True when this browser can record at all (secure context, getUserMedia, MediaRecorder). */
  static isSupported(): boolean {
    return (
      globalThis.isSecureContext !== false &&
      typeof globalThis.MediaRecorder === 'function' &&
      typeof globalThis.navigator?.mediaDevices?.getUserMedia === 'function'
    );
  }

  /**
   * Asks for the microphone (the browser shows its prompt now, not before) and starts recording.
   * Resolves null once recording, or the reason it could not start. `onDone` gets the result
   * when recording stops – by stop(), at AUDIO_MAX_SECONDS, or when the microphone goes away.
   */
  async start(onDone: (outcome: RecordingOutcome) => void): Promise<RecorderProblem | null> {
    if (this._state() !== 'idle') return 'failed';
    if (!Recorder.isSupported()) return 'unsupported';
    const generation = ++this.generation;
    this._state.set('requesting');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      if (generation === this.generation) this._state.set('idle');
      return problemOf(err);
    }
    if (generation !== this.generation) {
      stopTracks(stream);
      return 'failed';
    }

    const type = pickRecordingType(MediaRecorder.isTypeSupported?.bind(MediaRecorder));
    let recorder: MediaRecorder;
    try {
      recorder = type
        ? new MediaRecorder(stream, { mimeType: type.mimeType })
        : new MediaRecorder(stream);
    } catch {
      stopTracks(stream);
      this._state.set('idle');
      return 'failed';
    }

    this.stream = stream;
    this.recorder = recorder;
    this.onDone = onDone;
    this.chunks = [];
    recorder.ondataavailable = (e: BlobEvent) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };
    recorder.onstop = () => this.finish(type);
    recorder.onerror = () => this.fail();
    for (const track of stream.getAudioTracks()) {
      track.addEventListener('ended', () => this.stop());
    }

    try {
      recorder.start();
    } catch {
      this.release();
      this.onDone = null;
      this._state.set('idle');
      return 'failed';
    }
    this.startMeter(stream);
    this.startedAt = Date.now();
    this._elapsed.set(0);
    this._state.set('recording');
    this.tick = setInterval(
      () => this.onTick(),
      this.reducedMotion ? TICK_MS.reducedMotion : TICK_MS.normal,
    );
    this.autoStop = setTimeout(() => this.stop(), AUDIO_MAX_SECONDS * 1000);
    return null;
  }

  /** Stops recording; onDone is called once the recorder has handed over the audio. */
  stop(): void {
    if (this._state() !== 'recording' || !this.recorder) return;
    this._state.set('stopping');
    this.clearTimers();
    this._elapsed.set(this.secondsSoFar());
    try {
      this.recorder.stop();
    } catch {
      this.fail();
      return;
    }
    // Some browsers never fire `stop` if the track died first; never keep the mic open.
    this.stopFallback = setTimeout(() => this.fail(), STOP_FALLBACK_MS);
  }

  /** Cancels without a result and releases the microphone (navigation, destroy). */
  dispose(): void {
    this.generation++;
    this.onDone = null;
    const recorder = this.recorder;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Already stopped.
        }
      }
    }
    this.release();
    this._state.set('idle');
  }

  private finish(type: RecordingType | null): void {
    const mimeType = this.recorder?.mimeType || type?.mimeType || '';
    const blob = new Blob(this.chunks, mimeType ? { type: mimeType } : undefined);
    const seconds = Math.min(this.secondsSoFar(), AUDIO_MAX_SECONDS);
    const done = this.onDone;
    this.onDone = null;
    this.release();
    this._state.set('idle');
    if (!done) return;
    if (blob.size === 0) done({ ok: false, reason: 'empty' });
    else if (blob.size > AUDIO_MAX_BYTES) done({ ok: false, reason: 'tooBig' });
    else {
      const filename = `optagelse.${extensionFor(mimeType)}`;
      done({ ok: true, recording: { blob, filename, mimeType, seconds } });
    }
  }

  private fail(): void {
    const done = this.onDone;
    this.onDone = null;
    if (this.recorder) {
      this.recorder.onstop = null;
      this.recorder.onerror = null;
    }
    this.release();
    this._state.set('idle');
    done?.({ ok: false, reason: 'failed' });
  }

  private startMeter(stream: MediaStream): void {
    const g = globalThis as unknown as {
      AudioContext?: AudioContextCtor;
      webkitAudioContext?: AudioContextCtor;
    };
    const Ctor = g.AudioContext ?? g.webkitAudioContext;
    if (!Ctor) return;
    try {
      const context = new Ctor();
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      context.createMediaStreamSource(stream).connect(analyser);
      this.context = context;
      this.analyser = analyser;
      this.samples = new Uint8Array(analyser.fftSize);
    } catch {
      // The meter is a nicety; recording works without it.
      this.closeContext();
    }
  }

  private onTick(): void {
    this._elapsed.set(Math.min(this.secondsSoFar(), AUDIO_MAX_SECONDS));
    if (!this.analyser || !this.samples) return;
    this.analyser.getByteTimeDomainData(this.samples);
    let sum = 0;
    for (const v of this.samples) {
      const x = (v - 128) / 128;
      sum += x * x;
    }
    const rms = Math.sqrt(sum / this.samples.length);
    this._level.set(Math.min(1, rms * 4));
  }

  private secondsSoFar(): number {
    return this.startedAt ? Math.floor((Date.now() - this.startedAt) / 1000) : 0;
  }

  private clearTimers(): void {
    if (this.tick) clearInterval(this.tick);
    if (this.autoStop) clearTimeout(this.autoStop);
    if (this.stopFallback) clearTimeout(this.stopFallback);
    this.tick = this.autoStop = this.stopFallback = null;
  }

  private closeContext(): void {
    const context = this.context;
    this.context = null;
    this.analyser = null;
    this.samples = null;
    if (context && context.state !== 'closed') context.close().catch(() => undefined);
  }

  /** Stops every track and closes the AudioContext, so the mic indicator goes away. */
  private release(): void {
    this.clearTimers();
    if (this.stream) stopTracks(this.stream);
    this.stream = null;
    this.recorder = null;
    this.chunks = [];
    this.startedAt = 0;
    this._level.set(0);
    this.closeContext();
  }
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

function problemOf(err: unknown): RecorderProblem {
  const name = typeof err === 'object' && err !== null && 'name' in err ? String(err.name) : '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return 'denied';
  }
  if (
    name === 'NotFoundError' ||
    name === 'OverconstrainedError' ||
    name === 'DevicesNotFoundError'
  ) {
    return 'noMic';
  }
  if (name === 'NotReadableError' || name === 'AbortError' || name === 'TrackStartError') {
    return 'busy';
  }
  if (name === 'TypeError' || name === 'NotSupportedError') return 'unsupported';
  return 'failed';
}

function prefersReducedMotion(): boolean {
  try {
    return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    return false;
  }
}
