import { type Meal, PARSE_TEXT_MAX, type ParseResult } from '@mundfuld/shared';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, T, TextField } from '@/components/ui';
import { da } from '@/i18n/da';
import { localTimeString } from '@/lib/format';
import { useSession } from '@/lib/session';
import { isNetworkError } from '@/lib/offline-queue';
import { audioFile, deleteFile, micPermissionUndetermined } from './media';
import {
  LinkButton,
  OpenSettings,
  Problem,
  RecordButton,
  RecordingTimer,
  StepText,
  errorInfo,
} from './parts';
import {
  type RecorderProblem,
  type RecordingOutcome,
  useVoiceRecorder,
} from './use-voice-recorder';

/** When the staged progress message changes while Claude works (web: log-steps.ts). */
export const STEP_DELAYS_MS = { almost: 5000 } as const;

type VoiceError = {
  message: string;
  code: string | null;
  action: 'retryTranscribe' | 'retryParse' | 'recordAgain' | null;
};

/** Transcription errors where sending the same audio again won't help (web: voice-log.ts). */
const RECORD_AGAIN_CODES = new Set([
  'UNSUPPORTED_AUDIO',
  'AUDIO_TOO_LONG',
  'EMPTY_TRANSCRIPT',
  'PAYLOAD_TOO_LARGE',
  'VALIDATION_FAILED',
]);
/** Parse errors where the recording's ai_requests row can't be used any more (the text can). */
const RECORDING_GONE_CODES = new Set(['ALREADY_PARSED', 'TRANSCRIPT_EXPIRED', 'NOT_FOUND']);

type Props = {
  meal: Meal;
  onParsed: (result: ParseResult) => void;
  /** "Skriv i stedet": switch to the text tab, optionally with the transcript. */
  onWriteInstead: (text?: string) => void;
  /** True while recording/sending, so the tabs can be locked. */
  onBusyChange?: (busy: boolean) => void;
  /** Beta "offline": explain that voice needs the net instead of the generic network error. */
  offlineOn?: boolean;
};

/**
 * "Tal" (SPEC.md F4): record → POST /api/log/transcribe → edit the transcript → POST
 * /api/log/parse with the transcribe row's aiRequestId → review. Same flow and error handling
 * as the web's voice-log.ts.
 */
export function VoicePanel({ meal, onParsed, onWriteInstead, onBusyChange, offlineOn }: Props) {
  const { api } = useSession();
  const recorder = useVoiceRecorder();
  const [busy, setBusy] = useState<'transcribing' | 'parsing' | null>(null);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [problem, setProblem] = useState<RecorderProblem | null>(null);
  const [error, setError] = useState<VoiceError | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [parseStep, setParseStep] = useState('');
  /** The recording, kept only until the transcription succeeds so "Prøv igen" can resend it. */
  const pending = useRef<string | null>(null);
  /** The /transcribe row; used for one parse only (the server marks it as used). */
  const aiRequestId = useRef<string | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const alive = useRef(true);
  /** Hold to talk: the finger was lifted (stop as soon as the recording has started). */
  const released = useRef(false);
  /** The profile's "Send automatisk" (Indstillinger): skip the transcript step when true. */
  const autoSend = useRef(false);

  useEffect(() => {
    // Loaded while the user records; if it fails, the transcript is simply shown first.
    api
      .getProfile()
      .then((p) => {
        autoSend.current = p?.autoSendTranscript ?? false;
      })
      .catch(() => undefined);
  }, [api]);

  // The "first time the phone asks…" explainer only makes sense before the first prompt.
  const [micUndetermined, setMicUndetermined] = useState(false);
  useEffect(() => {
    let on = true;
    micPermissionUndetermined().then((u) => on && setMicUndetermined(u));
    return () => {
      on = false;
    };
  }, [recorder.state]);

  const recording = recorder.state === 'recording';
  const working = busy !== null || recorder.state !== 'idle';

  useEffect(() => {
    onBusyChange?.(working);
  }, [working, onBusyChange]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      timers.current.forEach(clearTimeout);
      deleteFile(pending.current);
      pending.current = null;
    };
  }, []);

  function dropPending() {
    deleteFile(pending.current);
    pending.current = null;
  }

  async function toggle() {
    if (recording) return void recorder.stop();
    if (recorder.state !== 'idle' || busy !== null) return;
    setProblem(null);
    setError(null);
    setInputError(null);
    dropPending();
    aiRequestId.current = null;
    const p = await recorder.start((outcome) => void onRecorded(outcome));
    if (p && alive.current) setProblem(p);
  }

  async function onRecorded(outcome: RecordingOutcome) {
    if (!alive.current) return;
    if (!outcome.ok) {
      const message = {
        tooBig: da.aiLog.voice.tooBig,
        empty: da.aiLog.voice.emptyRecording,
        failed: da.aiLog.voice.micFailed,
      }[outcome.reason];
      setError({ message, code: null, action: 'recordAgain' });
      return;
    }
    pending.current = outcome.uri;
    await transcribe();
  }

  async function transcribe() {
    const uri = pending.current;
    if (!uri) return;
    setError(null);
    setBusy('transcribing');
    let text: string;
    try {
      const res = await api.transcribe(audioFile(uri));
      if (!alive.current) return;
      dropPending();
      aiRequestId.current = res.aiRequestId;
      text = res.transcript.trim();
    } catch (err) {
      if (!alive.current) return;
      const { message: serverMessage, code } = errorInfo(err);
      const message = offlineOn && isNetworkError(err) ? da.offline.voiceNeedsNet : serverMessage;
      const action =
        code === 'RATE_LIMITED'
          ? null
          : code && RECORD_AGAIN_CODES.has(code)
            ? 'recordAgain'
            : 'retryTranscribe';
      if (action !== 'retryTranscribe') dropPending();
      setError({ message, code, action });
      setBusy(null);
      return;
    }
    setBusy(null);

    if (autoSend.current && text && text.length <= PARSE_TEXT_MAX) {
      await parse(text);
      return;
    }
    setTranscript(text);
    if (!text) setInputError(da.aiLog.voice.emptyTranscript);
    else if (text.length > PARSE_TEXT_MAX) setInputError(da.log.tooLong);
  }

  async function submitTranscript() {
    if (busy !== null) return;
    const text = (transcript ?? '').trim();
    setError(null);
    if (!text) return setInputError(da.aiLog.voice.emptyTranscript);
    if (text.length > PARSE_TEXT_MAX) return setInputError(da.log.tooLong);
    setInputError(null);
    await parse(text);
  }

  async function parse(text: string) {
    setBusy('parsing');
    setError(null);
    setParseStep(da.aiLog.steps.matching);
    timers.current.push(
      setTimeout(() => alive.current && setParseStep(da.aiLog.steps.almost), STEP_DELAYS_MS.almost),
    );
    const id = aiRequestId.current;
    // The server marks the row as used on the first parse, even if it fails; a retry is a
    // plain text parse.
    aiRequestId.current = null;
    try {
      const result = await api.parseText({
        text,
        meal,
        localTime: localTimeString(),
        ...(id ? { aiRequestId: id } : {}),
      });
      if (!alive.current) return;
      onParsed(result);
    } catch (err) {
      if (!alive.current) return;
      const { message, code } = errorInfo(err);
      const action =
        code === 'RATE_LIMITED' || (code && RECORDING_GONE_CODES.has(code)) ? null : 'retryParse';
      setError({ message, code, action });
      // Auto-send failed: show the transcript so the user can fix it or try again.
      setTranscript((t) => (t === null ? text : t));
    } finally {
      timers.current.forEach(clearTimeout);
      timers.current = [];
      if (alive.current) {
        setParseStep('');
        setBusy(null);
      }
    }
  }

  function recordAgain() {
    setTranscript(null);
    setError(null);
    setInputError(null);
    dropPending();
    aiRequestId.current = null;
  }

  const step =
    recorder.state === 'requesting'
      ? da.aiLog.steps.askingMic
      : recording
        ? da.aiLog.steps.listening
        : recorder.state === 'stopping' || busy === 'transcribing'
          ? da.aiLog.steps.transcribing
          : busy === 'parsing'
            ? parseStep
            : '';

  return (
    <View style={styles.panel}>
      {transcript === null ? (
        <Card gap={16} style={styles.hero}>
          {recorder.state === 'idle' && busy === null ? (
            <T style={styles.center}>{da.aiLog.voice.intro}</T>
          ) : null}
          <RecordButton
            recording={recording}
            label={recording ? da.aiLog.voice.stop : da.aiLog.voice.start}
            onPress={() => void toggle()}
            onHoldStart={() => {
              released.current = false;
              void toggle().then(() => {
                // Let go while the microphone was still starting: stop right away.
                if (released.current) void recorder.stop();
              });
            }}
            onHoldEnd={() => {
              released.current = true;
              void recorder.stop();
            }}
            hint={da.aiLog.voice.holdHint}
            disabled={
              busy !== null || recorder.state === 'requesting' || recorder.state === 'stopping'
            }
            testID="record"
          />
          {recording ? (
            <RecordingTimer
              elapsed={recorder.elapsed}
              max={recorder.maxSeconds}
              levels={recorder.levels}
            />
          ) : null}
          {recorder.state === 'idle' && busy === null && micUndetermined ? (
            <T variant="caption" tone="muted" style={styles.center}>
              {da.aiLog.voice.micExplain}
            </T>
          ) : null}
        </Card>
      ) : (
        <>
          <TextField
            label={da.aiLog.voice.transcriptLabel}
            hint={da.aiLog.voice.transcriptHint}
            error={inputError}
            value={transcript}
            onChangeText={setTranscript}
            multiline
            maxLength={PARSE_TEXT_MAX + 200}
            editable={busy === null}
            testID="voice-transcript"
          />
          {/* Static label: StepText below is the one progress indicator while parsing. */}
          <Button
            label={da.aiLog.voice.find}
            icon="sparkles"
            onPress={() => void submitTranscript()}
            disabled={busy !== null}
          />
          <Button
            label={da.aiLog.voice.recordAgain}
            icon="mic"
            variant="secondary"
            onPress={recordAgain}
            disabled={busy !== null}
          />
        </>
      )}

      <StepText text={step} />

      {problem ? (
        <Problem
          testID="problem"
          {...(problem.kind === 'denied' ? { title: da.aiLog.voice.deniedTitle } : {})}
          actions={
            <>
              {problem.kind === 'denied' && !problem.canAskAgain ? <OpenSettings /> : null}
              {problem.kind === 'failed' || problem.canAskAgain ? (
                <LinkButton label={da.review.tryAgain} onPress={() => void toggle()} />
              ) : null}
              <LinkButton label={da.aiLog.voice.writeInstead} onPress={() => onWriteInstead()} />
            </>
          }
        >
          {problem.kind === 'denied' ? da.aiLog.voice.denied : da.aiLog.voice.micFailed}
        </Problem>
      ) : null}

      {error ? (
        <Problem
          testID="error"
          actions={
            <>
              {error.action === 'retryTranscribe' ? (
                <LinkButton label={da.review.tryAgain} onPress={() => void transcribe()} />
              ) : error.action === 'retryParse' ? (
                <LinkButton label={da.review.tryAgain} onPress={() => void submitTranscript()} />
              ) : error.action === 'recordAgain' ? (
                <LinkButton label={da.aiLog.voice.recordAgain} onPress={recordAgain} />
              ) : null}
              {error.code !== 'RATE_LIMITED' ? (
                <LinkButton
                  label={da.aiLog.voice.writeInstead}
                  onPress={() => onWriteInstead(transcript ?? undefined)}
                />
              ) : null}
            </>
          }
        >
          {error.message}
        </Problem>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 16 },
  hero: { alignItems: 'center', paddingVertical: 24 },
  center: { textAlign: 'center' },
});
