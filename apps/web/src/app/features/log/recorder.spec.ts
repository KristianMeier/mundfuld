import { TestBed } from '@angular/core/testing';
import { AUDIO_MAX_BYTES, AUDIO_MAX_SECONDS } from '@mundfuld/shared';
import {
  FakeAudioContext,
  FakeMediaRecorder,
  FakeStream,
  setMediaDevices,
} from './fake-media.testing';
import { Recorder, type RecordingOutcome, extensionFor, pickRecordingType } from './recorder';

describe('pickRecordingType', () => {
  it('prefers webm/opus, then webm, then mp4 (Safari)', () => {
    expect(pickRecordingType(() => true)?.mimeType).toBe('audio/webm;codecs=opus');
    expect(pickRecordingType((t) => t === 'audio/webm')?.mimeType).toBe('audio/webm');
    expect(pickRecordingType((t) => t.startsWith('audio/mp4'))).toEqual({
      mimeType: 'audio/mp4',
      extension: 'm4a',
    });
    expect(pickRecordingType((t) => t === 'audio/mp4;codecs=mp4a.40.2')?.extension).toBe('m4a');
  });

  it('returns null when nothing fits, isTypeSupported is missing or throws', () => {
    expect(pickRecordingType(() => false)).toBeNull();
    expect(pickRecordingType(undefined)).toBeNull();
    expect(
      pickRecordingType((t) => {
        if (t.includes('webm')) throw new Error('nope');
        return true;
      })?.mimeType,
    ).toBe('audio/mp4');
  });

  it('maps the produced MIME type to an extension', () => {
    expect(extensionFor('audio/webm;codecs=opus')).toBe('webm');
    expect(extensionFor('audio/mp4')).toBe('m4a');
    expect(extensionFor('audio/mp4;codecs=mp4a.40.2')).toBe('m4a');
    expect(extensionFor('audio/ogg;codecs=opus')).toBe('ogg');
    expect(extensionFor('')).toBe('webm');
  });
});

describe('Recorder', () => {
  let stream: FakeStream;
  const getUserMedia = vi.fn();
  let recorder: Recorder;
  let outcomes: RecordingOutcome[];
  const onDone = (o: RecordingOutcome) => outcomes.push(o);

  beforeEach(() => {
    vi.useFakeTimers();
    FakeMediaRecorder.reset();
    FakeAudioContext.instances = [];
    stream = new FakeStream();
    getUserMedia.mockReset().mockResolvedValue(stream);
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('isSecureContext', true);
    setMediaDevices(getUserMedia);
    outcomes = [];
    TestBed.configureTestingModule({ providers: [Recorder] });
    recorder = TestBed.inject(Recorder);
  });

  afterEach(() => {
    recorder.dispose();
    vi.unstubAllGlobals();
    setMediaDevices(undefined);
    vi.useRealTimers();
  });

  it('does not ask for the microphone before start()', () => {
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(recorder.state()).toBe('idle');
  });

  it('records webm/opus, ticks the timer and level, and releases the mic on stop', async () => {
    expect(await recorder.start(onDone)).toBeNull();
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(recorder.state()).toBe('recording');
    expect(FakeMediaRecorder.instances[0]?.mimeType).toBe('audio/webm;codecs=opus');

    await vi.advanceTimersByTimeAsync(3200);
    expect(recorder.elapsed()).toBe(3);
    expect(recorder.level()).toBeGreaterThan(0);

    recorder.stop();
    expect(recorder.state()).toBe('stopping');
    await vi.advanceTimersByTimeAsync(0);
    expect(recorder.state()).toBe('idle');
    expect(outcomes).toHaveLength(1);
    const o = outcomes[0]!;
    expect(o.ok).toBe(true);
    if (o.ok) {
      expect(o.recording.filename).toBe('optagelse.webm');
      expect(o.recording.mimeType).toBe('audio/webm;codecs=opus');
      expect(o.recording.blob.size).toBe(1000);
      expect(o.recording.seconds).toBe(3);
    }
    expect(stream.tracks.every((t) => t.stopped)).toBe(true);
    expect(FakeAudioContext.instances[0]?.state).toBe('closed');
    expect(recorder.level()).toBe(0);
  });

  it('uses audio/mp4 and .m4a where webm is not supported (Safari)', async () => {
    FakeMediaRecorder.supported = new Set(['audio/mp4']);
    await recorder.start(onDone);
    expect(FakeMediaRecorder.instances[0]?.mimeType).toBe('audio/mp4');
    recorder.stop();
    await vi.advanceTimersByTimeAsync(0);
    const o = outcomes[0]!;
    expect(o.ok && o.recording.filename).toBe('optagelse.m4a');
  });

  it('stops by itself at AUDIO_MAX_SECONDS', async () => {
    await recorder.start(onDone);
    await vi.advanceTimersByTimeAsync(AUDIO_MAX_SECONDS * 1000 - 100);
    expect(recorder.state()).toBe('recording');
    expect(outcomes).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(recorder.state()).toBe('idle');
    expect(outcomes).toHaveLength(1);
    const o = outcomes[0]!;
    expect(o.ok && o.recording.seconds).toBe(AUDIO_MAX_SECONDS);
    expect(stream.tracks[0]?.stopped).toBe(true);
  });

  it('rejects a recording over AUDIO_MAX_BYTES', async () => {
    FakeMediaRecorder.nextData = new Blob([new Uint8Array(AUDIO_MAX_BYTES + 1)]);
    await recorder.start(onDone);
    recorder.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(outcomes).toEqual([{ ok: false, reason: 'tooBig' }]);
    expect(stream.tracks[0]?.stopped).toBe(true);
  });

  it('reports an empty recording', async () => {
    FakeMediaRecorder.nextData = new Blob([]);
    await recorder.start(onDone);
    recorder.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(outcomes).toEqual([{ ok: false, reason: 'empty' }]);
  });

  it('maps permission and device errors', async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
    expect(await recorder.start(onDone)).toBe('denied');
    expect(recorder.state()).toBe('idle');
    getUserMedia.mockRejectedValueOnce(new DOMException('none', 'NotFoundError'));
    expect(await recorder.start(onDone)).toBe('noMic');
    getUserMedia.mockRejectedValueOnce(new DOMException('in use', 'NotReadableError'));
    expect(await recorder.start(onDone)).toBe('busy');
    expect(outcomes).toHaveLength(0);
  });

  it('is unsupported without MediaRecorder, getUserMedia or a secure context', async () => {
    vi.stubGlobal('MediaRecorder', undefined);
    expect(await recorder.start(onDone)).toBe('unsupported');
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    setMediaDevices(undefined);
    expect(await recorder.start(onDone)).toBe('unsupported');
    setMediaDevices(getUserMedia);
    vi.stubGlobal('isSecureContext', false);
    expect(await recorder.start(onDone)).toBe('unsupported');
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('still records without AudioContext (no level meter)', async () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(await recorder.start(onDone)).toBeNull();
    await vi.advanceTimersByTimeAsync(500);
    expect(recorder.level()).toBe(0);
    recorder.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(outcomes[0]?.ok).toBe(true);
  });

  it('stops when the microphone track ends', async () => {
    await recorder.start(onDone);
    stream.tracks[0]!.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(outcomes[0]?.ok).toBe(true);
  });

  it('dispose() releases the mic without a result', async () => {
    await recorder.start(onDone);
    recorder.dispose();
    await vi.advanceTimersByTimeAsync(AUDIO_MAX_SECONDS * 1000);
    expect(outcomes).toHaveLength(0);
    expect(stream.tracks[0]?.stopped).toBe(true);
    expect(FakeAudioContext.instances[0]?.state).toBe('closed');
    expect(recorder.state()).toBe('idle');
  });

  it('drops a stream granted after dispose()', async () => {
    let grant!: (s: FakeStream) => void;
    getUserMedia.mockReturnValueOnce(new Promise((r) => (grant = r)));
    const started = recorder.start(onDone);
    expect(recorder.state()).toBe('requesting');
    recorder.dispose();
    grant(stream);
    expect(await started).toBe('failed');
    expect(stream.tracks[0]?.stopped).toBe(true);
    expect(FakeMediaRecorder.instances).toHaveLength(0);
  });

  it('releases the mic when its injector is destroyed', async () => {
    await recorder.start(onDone);
    TestBed.resetTestingModule();
    expect(stream.tracks[0]?.stopped).toBe(true);
  });
});
