import { AUDIO_MAX_BYTES, AUDIO_MAX_SECONDS } from '@mundfuld/shared';
import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { VOICE_RECORDING, deleteFile, fileSize } from './media';

export type RecorderState = 'idle' | 'requesting' | 'recording' | 'stopping';

/** Why recording could not start. */
export type RecorderProblem = { kind: 'denied'; canAskAgain: boolean } | { kind: 'failed' };

export type RecordingOutcome =
  { ok: true; uri: string; size: number } | { ok: false; reason: 'empty' | 'tooBig' | 'failed' };

/** Shorter than this counts as "no sound" (an accidental double tap). */
const MIN_RECORDING_MS = 700;

/** How many level samples the live meter shows (one every LEVEL_INTERVAL_MS). */
export const LEVEL_SAMPLES = 28;
const LEVEL_INTERVAL_MS = 100;
/** dBFS at or below this draws as silence; 0 dBFS is full scale. */
const SILENCE_DB = -50;

/** expo-audio's metering (dBFS, about -160…0) → 0…1 for the meter. */
export function levelFromDb(db: number | undefined): number {
  if (db === undefined || !Number.isFinite(db)) return 0;
  return Math.min(1, Math.max(0, (db - SILENCE_DB) / -SILENCE_DB));
}

/**
 * Microphone recording with expo-audio for "Tal" and "Billede + tale": asks for the
 * permission, records m4a (VOICE_RECORDING), shows elapsed seconds and stops by itself after
 * 60 s (SPEC.md 9.5). The file stays in the app's cache until the caller deletes it.
 */
export function useVoiceRecorder() {
  const recorder = useAudioRecorder(VOICE_RECORDING);
  const [state, setStateValue] = useState<RecorderState>('idle');
  const [elapsed, setElapsed] = useState(0);
  /** The latest audio levels (0…1), oldest first, for the live meter. */
  const [levels, setLevels] = useState<number[]>([]);
  const stateRef = useRef<RecorderState>('idle');
  const onDone = useRef<((outcome: RecordingOutcome) => void) | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);
  const alive = useRef(true);

  const setState = useCallback((s: RecorderState) => {
    stateRef.current = s;
    if (alive.current) setStateValue(s);
  }, []);

  const clearTimer = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }, []);

  const stop = useCallback(async () => {
    if (stateRef.current !== 'recording') return;
    clearTimer();
    setState('stopping');
    const durationMs = Date.now() - startedAt.current;
    try {
      await recorder.stop();
    } catch {
      // Already stopped (e.g. by the native 60 s limit): the file is still there.
    }
    setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
    const uri = recorder.uri;
    const done = onDone.current;
    onDone.current = null;
    setState('idle');
    if (alive.current) {
      setElapsed(0);
      setLevels([]);
    }
    if (!alive.current) return deleteFile(uri);
    if (!uri) return done?.({ ok: false, reason: 'failed' });
    const size = fileSize(uri);
    if (durationMs < MIN_RECORDING_MS) {
      deleteFile(uri);
      return done?.({ ok: false, reason: 'empty' });
    }
    if (size > AUDIO_MAX_BYTES) {
      deleteFile(uri);
      return done?.({ ok: false, reason: 'tooBig' });
    }
    done?.({ ok: true, uri, size });
  }, [recorder, clearTimer, setState]);

  /** Starts recording; `done` gets the file when it stops (button or the 60 s limit). */
  const start = useCallback(
    async (done: (outcome: RecordingOutcome) => void): Promise<RecorderProblem | null> => {
      if (stateRef.current !== 'idle') return null;
      setState('requesting');
      try {
        const perm = await requestRecordingPermissionsAsync();
        if (!perm.granted) {
          setState('idle');
          return { kind: 'denied', canAskAgain: perm.canAskAgain };
        }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        // The native limit is a safety net; the timer below stops at exactly 60 s.
        recorder.record({ forDuration: AUDIO_MAX_SECONDS + 1 });
      } catch {
        setState('idle');
        return { kind: 'failed' };
      }
      if (!alive.current) {
        recorder.stop().catch(() => undefined);
        return null;
      }
      onDone.current = done;
      startedAt.current = Date.now();
      setElapsed(0);
      setLevels([]);
      setState('recording');
      timer.current = setInterval(() => {
        const ms = Date.now() - startedAt.current;
        setElapsed(Math.min(AUDIO_MAX_SECONDS, Math.floor(ms / 1000)));
        // VOICE_RECORDING has isMeteringEnabled, so the status carries the current level.
        let db: number | undefined;
        try {
          db = recorder.getStatus?.().metering;
        } catch {
          db = undefined;
        }
        setLevels((l) => [...l.slice(1 - LEVEL_SAMPLES), levelFromDb(db)]);
        if (ms >= AUDIO_MAX_SECONDS * 1000) void stop();
      }, LEVEL_INTERVAL_MS);
      return null;
    },
    [recorder, setState, stop],
  );

  useEffect(() => {
    alive.current = true;
    return () => {
      // Leaving the screen (back button) while recording: stop and throw the file away.
      alive.current = false;
      clearTimer();
      if (stateRef.current === 'recording') {
        onDone.current = null;
        setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
        // useAudioRecorder may already have released the native recorder (its cleanup can run
        // first), so every call here is guarded.
        try {
          const uri = recorder.uri;
          recorder
            .stop()
            .catch(() => undefined)
            .finally(() => deleteFile(uri));
        } catch {
          // Released: the native side has stopped recording already.
        }
      }
    };
  }, [recorder, clearTimer]);

  return { state, elapsed, levels, maxSeconds: AUDIO_MAX_SECONDS, start, stop };
}

/** 75 → "1:15" */
export function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
