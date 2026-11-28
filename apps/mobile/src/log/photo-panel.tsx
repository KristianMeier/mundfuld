import { LOG_UPLOAD_MAX_BYTES, type Meal, type ParseResult } from '@mundfuld/shared';
import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Body, Button, Card, IconWell, T } from '@/components/ui';
import { RADIUS } from '@/theme/tokens';
import { da } from '@/i18n/da';
import { localTimeString } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme/use-theme';
import {
  PhotoError,
  type PhotoProblem,
  type PreparedPhoto,
  audioFile,
  deleteFile,
  imageFile,
  pickPhoto,
  preparePhoto,
} from './media';
import { isNetworkError } from '@/lib/offline-queue';
import { placeStore } from '@/lib/place-store';
import { CanteenControls } from './canteen-controls';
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

export type PhotoSource = 'photo' | 'photo_voice';

/** Photo: one request does it all, so the steps are timed guesses (web: log-steps.ts). */
export const PHOTO_STEP_DELAYS_MS = {
  withVoice: { looking: 2000, matching: 6000, almost: 10000 },
  photoOnly: { looking: 0, matching: 4000, almost: 8000 },
} as const;

type PhotoErrorState = {
  message: string;
  code: string | null;
  action: 'retry' | 'recordAgain' | 'newPhoto' | 'withoutComment' | null;
};

/** Errors where the photo itself has to change (web: photo-log.ts). */
const NEW_PHOTO_CODES = new Set(['UNSUPPORTED_IMAGE', 'PAYLOAD_TOO_LARGE', 'VALIDATION_FAILED']);
/** Errors where the comment has to be recorded again. */
const RECORD_AGAIN_CODES = new Set(['UNSUPPORTED_AUDIO', 'AUDIO_TOO_LONG', 'EMPTY_TRANSCRIPT']);

const PREPARE_TEXT: Record<PhotoProblem, string> = {
  unreadable: da.aiLog.photo.unreadable,
  tooBig: da.aiLog.photo.tooBig,
  failed: da.aiLog.photo.failed,
};

type Props = {
  /** false = "Billede", true = "Billede + tale". */
  withVoice: boolean;
  meal: Meal;
  onParsed: (result: ParseResult, source: PhotoSource) => void;
  onBusyChange?: (busy: boolean) => void;
  /** Beta "canteen": show the "Kantine/buffet" toggle and the place. */
  canteen?: boolean;
  /**
   * Beta "offline": called with the prepared photo when the phone has no net; resolves true
   * when the photo was queued (the screen then shows "Gemt – sendes, når du er online").
   */
  onOffline?: (photoUri: string) => Promise<boolean>;
  /** DESIGN-APP.md: Foto opens the camera directly (once, when the tab is opened). */
  autoCamera?: boolean;
};

/**
 * "Billede" and "Billede + tale" (SPEC.md F4, 6.1): take or pick a photo → scale it to ≤ 1568 px
 * JPEG on the phone (no EXIF) → [record a short comment] → ONE multipart POST /api/log/parse →
 * review. The photo and the recording are temporary cache files, deleted when no longer needed.
 */
export function PhotoPanel({
  withVoice,
  meal,
  onParsed,
  onBusyChange,
  canteen = false,
  onOffline,
  autoCamera = false,
}: Props) {
  const { api } = useSession();
  const { colors } = useTheme();
  const recorder = useVoiceRecorder();
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PhotoErrorState | null>(null);
  const [micProblem, setMicProblem] = useState<RecorderProblem | null>(null);
  const [cameraDenied, setCameraDenied] = useState<{ canAskAgain: boolean } | null>(null);
  const [sendStep, setSendStep] = useState('');
  /** The comment, kept until the parse succeeds so "Prøv igen" can resend it. */
  const comment = useRef<{ uri: string; size: number } | null>(null);
  const photoRef = useRef<PreparedPhoto | null>(null);
  const lastWithComment = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const alive = useRef(true);

  // The beta switches load after the camera may have opened: read the latest value.
  const canteenRef = useRef(canteen);
  canteenRef.current = canteen;

  const recording = recorder.state === 'recording';
  const locked = busy || preparing || recorder.state !== 'idle';

  useEffect(() => {
    onBusyChange?.(locked);
  }, [locked, onBusyChange]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      timers.current.forEach(clearTimeout);
      deleteFile(photoRef.current?.uri);
      deleteFile(comment.current?.uri);
    };
  }, []);

  // DESIGN-APP.md "Foto: opens the camera directly (no intermediate screen)".
  const autoOpened = useRef(false);
  useEffect(() => {
    if (!autoCamera || autoOpened.current) return;
    autoOpened.current = true;
    void take('camera');
    // take() only reads refs and state setters; run once on mount.
  }, [autoCamera]);

  function setPhotoFile(p: PreparedPhoto | null) {
    if (photoRef.current && photoRef.current.uri !== p?.uri) deleteFile(photoRef.current.uri);
    photoRef.current = p;
    setPhoto(p);
  }

  function dropComment() {
    deleteFile(comment.current?.uri);
    comment.current = null;
  }

  async function take(source: 'camera' | 'library') {
    if (preparing || busy) return;
    setError(null);
    setMicProblem(null);
    setCameraDenied(null);
    let picked;
    try {
      picked = await pickPhoto(source);
    } catch {
      if (alive.current) setError({ message: da.aiLog.photo.failed, code: null, action: null });
      return;
    }
    if (!alive.current) return;
    if (picked.kind === 'denied') return setCameraDenied({ canAskAgain: picked.canAskAgain });
    if (picked.kind === 'canceled') return;
    setPreparing(true);
    let ready = false;
    try {
      const prepared = await preparePhoto(picked.uri);
      // The picker's own copy is not needed any more.
      deleteFile(picked.uri);
      if (!alive.current) return deleteFile(prepared.uri);
      setPhotoFile(prepared);
      ready = true;
    } catch (err) {
      if (!alive.current) return;
      const problem = err instanceof PhotoError ? err.problem : 'failed';
      setError({ message: PREPARE_TEXT[problem], code: null, action: null });
    } finally {
      if (alive.current) setPreparing(false);
    }
    // "Foto": the photo is sent as soon as it is ready (no extra "Find maden" tap). With the
    // canteen beta the user may still switch "Kantine/buffet" on, so it waits for the button.
    if (ready && !withVoice && !canteenRef.current && alive.current) await send(false);
  }

  function changePhoto() {
    setPhotoFile(null);
    dropComment();
    setError(null);
    setMicProblem(null);
  }

  async function toggleRecording() {
    if (recording) return void recorder.stop();
    if (recorder.state !== 'idle' || busy || !photoRef.current) return;
    setMicProblem(null);
    setError(null);
    dropComment();
    const p = await recorder.start((outcome) => void onRecorded(outcome));
    if (p && alive.current) setMicProblem(p);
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
    comment.current = { uri: outcome.uri, size: outcome.size };
    await send(true);
  }

  /** ONE call with the photo (and the comment for "Billede + tale"). */
  async function send(withComment: boolean) {
    const p = photoRef.current;
    const c = withComment ? comment.current : null;
    if (!p || (withComment && !c)) return;
    setError(null);
    setMicProblem(null);
    if (c && p.size + c.size > LOG_UPLOAD_MAX_BYTES) {
      dropComment();
      setError({ message: da.aiLog.photo.together, code: null, action: 'recordAgain' });
      return;
    }
    lastWithComment.current = !!c;
    setBusy(true);
    stageSteps(!!c);
    try {
      const result = await api.parseMedia({
        image: imageFile(p.uri),
        meal,
        localTime: localTimeString(),
        ...(c ? { audio: audioFile(c.uri) } : {}),
        ...(canteen && placeStore.get().canteenOn ? { canteen: true } : {}),
      });
      if (!alive.current) return;
      dropComment();
      onParsed(result, c ? 'photo_voice' : 'photo');
    } catch (err) {
      if (!alive.current) return;
      const { message, code } = errorInfo(err);
      // Beta "offline": without net the photo waits on the phone; a comment needs the net.
      if (onOffline && isNetworkError(err)) {
        if (c) {
          setError({ message: da.offline.commentNeedsNet, code, action: 'withoutComment' });
          return;
        }
        if (await onOffline(p.uri)) return;
      }
      let action: PhotoErrorState['action'] = 'retry';
      if (code === 'RATE_LIMITED') action = null;
      else if (code && RECORD_AGAIN_CODES.has(code)) action = 'recordAgain';
      else if (code === 'PAYLOAD_TOO_LARGE' && c) action = 'recordAgain';
      else if (code && NEW_PHOTO_CODES.has(code)) action = 'newPhoto';
      if (action === 'recordAgain') dropComment();
      setError({ message, code, action });
    } finally {
      timers.current.forEach(clearTimeout);
      timers.current = [];
      if (alive.current) {
        setSendStep('');
        setBusy(false);
      }
    }
  }

  function stageSteps(withCommentNow: boolean) {
    const delays = withCommentNow ? PHOTO_STEP_DELAYS_MS.withVoice : PHOTO_STEP_DELAYS_MS.photoOnly;
    setSendStep(withCommentNow ? da.aiLog.steps.transcribing : da.aiLog.steps.looking);
    const later = (text: string, ms: number) =>
      setTimeout(() => alive.current && setSendStep(text), ms);
    timers.current.push(
      later(da.aiLog.steps.looking, delays.looking),
      later(da.aiLog.steps.matching, delays.matching),
      later(da.aiLog.steps.almost, delays.almost),
    );
  }

  const step = preparing
    ? da.aiLog.photo.preparing
    : recorder.state === 'requesting'
      ? da.aiLog.steps.askingMic
      : recording
        ? da.aiLog.steps.listening
        : recorder.state === 'stopping'
          ? da.aiLog.steps.transcribing
          : busy
            ? sendStep
            : '';

  return (
    <View style={styles.panel}>
      {canteen ? <CanteenControls disabled={busy || recording} /> : null}
      {photo ? (
        <>
          <Image
            source={{ uri: photo.uri }}
            accessibilityLabel={da.aiLog.photo.preview}
            accessibilityRole="image"
            style={[
              styles.preview,
              { borderColor: colors.line, aspectRatio: photo.width / Math.max(1, photo.height) },
            ]}
            resizeMode="contain"
            testID="preview"
          />
          <Button
            label={da.aiLog.photo.changePhoto}
            icon="refresh"
            variant="quiet"
            align="center"
            onPress={changePhoto}
            disabled={locked}
          />
          {withVoice ? (
            <>
              <Body muted>{da.aiLog.photo.recordHint}</Body>
              <RecordButton
                recording={recording}
                label={recording ? da.aiLog.photo.stopComment : da.aiLog.photo.recordComment}
                onPress={() => void toggleRecording()}
                disabled={busy || recorder.state === 'requesting' || recorder.state === 'stopping'}
                testID="record"
              />
              {recording ? (
                <RecordingTimer
                  elapsed={recorder.elapsed}
                  max={recorder.maxSeconds}
                  levels={recorder.levels}
                />
              ) : (
                <Button
                  icon="sparkles"
                  label={da.aiLog.photo.sendWithoutComment}
                  variant="secondary"
                  onPress={() => void send(false)}
                  disabled={locked}
                />
              )}
            </>
          ) : canteen ? (
            // One progress indicator only (StepText below): the button keeps its label.
            <Button
              label={da.aiLog.photo.find}
              icon="sparkles"
              onPress={() => void send(false)}
              disabled={locked}
            />
          ) : null}
        </>
      ) : (
        <Card gap={16} style={styles.hero}>
          <IconWell icon="camera" size={56} />
          <T style={styles.center}>
            {withVoice ? da.aiLog.photo.introVoice : da.aiLog.photo.intro}
          </T>
          <Button
            label={da.aiLog.photo.takePhoto}
            icon="camera"
            style={styles.full}
            onPress={() => void take('camera')}
            disabled={preparing}
          />
          <Button
            label={da.aiLog.photo.choosePhoto}
            icon="image"
            variant="secondary"
            style={styles.full}
            onPress={() => void take('library')}
            disabled={preparing}
          />
          <T variant="caption" tone="muted" style={styles.center}>
            {da.aiLog.photo.privacy}
          </T>
        </Card>
      )}

      <StepText text={step} />

      {cameraDenied ? (
        <Problem
          testID="camera-denied"
          title={da.aiLog.photo.cameraDeniedTitle}
          actions={
            <>
              {cameraDenied.canAskAgain ? (
                <LinkButton label={da.review.tryAgain} onPress={() => void take('camera')} />
              ) : (
                <OpenSettings />
              )}
              <LinkButton label={da.aiLog.photo.choosePhoto} onPress={() => void take('library')} />
            </>
          }
        >
          {da.aiLog.photo.cameraDenied}
        </Problem>
      ) : null}

      {micProblem ? (
        <Problem
          testID="problem"
          {...(micProblem.kind === 'denied' ? { title: da.aiLog.voice.deniedTitle } : {})}
          actions={
            <>
              {micProblem.kind === 'denied' && !micProblem.canAskAgain ? <OpenSettings /> : null}
              <LinkButton
                label={da.aiLog.photo.sendWithoutComment}
                onPress={() => void send(false)}
              />
            </>
          }
        >
          {micProblem.kind === 'denied' ? da.aiLog.voice.denied : da.aiLog.voice.micFailed}
        </Problem>
      ) : null}

      {error ? (
        <Problem
          testID="error"
          actions={
            error.action === 'retry' ? (
              <LinkButton
                label={da.review.tryAgain}
                onPress={() => void send(lastWithComment.current)}
              />
            ) : error.action === 'recordAgain' ? (
              <LinkButton
                label={da.aiLog.photo.recordAgain}
                onPress={() => void toggleRecording()}
              />
            ) : error.action === 'withoutComment' ? (
              <LinkButton
                label={da.aiLog.photo.sendWithoutComment}
                onPress={() => void send(false)}
              />
            ) : error.action === 'newPhoto' ? (
              <LinkButton label={da.aiLog.photo.changePhoto} onPress={changePhoto} />
            ) : undefined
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
  preview: { width: '100%', maxHeight: 360, borderWidth: 1, borderRadius: RADIUS.card },
  hero: { alignItems: 'center', paddingVertical: 24 },
  center: { textAlign: 'center' },
  full: { alignSelf: 'stretch' },
});
