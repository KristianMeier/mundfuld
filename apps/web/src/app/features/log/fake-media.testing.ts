/**
 * Test doubles for getUserMedia, MediaRecorder and AudioContext (jsdom has none of them).
 * Only imported by specs.
 */

export class FakeTrack {
  stopped = false;
  private readonly ended: (() => void)[] = [];
  stop(): void {
    this.stopped = true;
  }
  addEventListener(type: string, fn: () => void): void {
    if (type === 'ended') this.ended.push(fn);
  }
  /** The device went away (unplugged, permission revoked). */
  end(): void {
    this.ended.forEach((fn) => fn());
  }
}

export class FakeStream {
  readonly tracks = [new FakeTrack()];
  getTracks(): FakeTrack[] {
    return this.tracks;
  }
  getAudioTracks(): FakeTrack[] {
    return this.tracks;
  }
}

export class FakeMediaRecorder {
  static supported = new Set<string>(['audio/webm;codecs=opus', 'audio/webm']);
  static instances: FakeMediaRecorder[] = [];
  /** What the next recorder hands over on stop. */
  static nextData: Blob = new Blob([new Uint8Array(1000)]);

  static isTypeSupported(type: string): boolean {
    return FakeMediaRecorder.supported.has(type);
  }

  state: 'inactive' | 'recording' = 'inactive';
  readonly mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(
    readonly stream: FakeStream,
    options?: { mimeType?: string },
  ) {
    this.mimeType = options?.mimeType ?? 'audio/webm';
    FakeMediaRecorder.instances.push(this);
  }

  start(): void {
    this.state = 'recording';
  }

  stop(): void {
    this.state = 'inactive';
    const data = FakeMediaRecorder.nextData;
    // Real recorders deliver the data and `stop` asynchronously.
    queueMicrotask(() => {
      this.ondataavailable?.({ data });
      this.onstop?.();
    });
  }

  static reset(): void {
    FakeMediaRecorder.supported = new Set(['audio/webm;codecs=opus', 'audio/webm']);
    FakeMediaRecorder.instances = [];
    FakeMediaRecorder.nextData = new Blob([new Uint8Array(1000)]);
  }
}

export class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  /** Byte sample the analyser reports (128 = silence). */
  static sample = 192;
  state: 'running' | 'closed' = 'running';

  constructor() {
    FakeAudioContext.instances.push(this);
  }
  createAnalyser() {
    return {
      fftSize: 2048,
      getByteTimeDomainData: (arr: Uint8Array) => arr.fill(FakeAudioContext.sample),
    };
  }
  createMediaStreamSource() {
    return { connect: () => undefined };
  }
  close(): Promise<void> {
    this.state = 'closed';
    return Promise.resolve();
  }
}

/** Puts navigator.mediaDevices in place (or removes it with `undefined`). */
export function setMediaDevices(
  getUserMedia: ((c: MediaStreamConstraints) => Promise<unknown>) | undefined,
): void {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: getUserMedia ? { getUserMedia } : undefined,
  });
}
