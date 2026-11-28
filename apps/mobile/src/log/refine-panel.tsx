import { REFINE_TEXT_MAX } from '@mundfuld/shared';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Alert, Button, Card, T, TextField } from '@/components/ui';
import { da } from '@/i18n/da';
import { haptic } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';
import { audioFile, deleteFile } from './media';
import { StepText, errorInfo } from './parts';
import { useVoiceRecorder } from './use-voice-recorder';

export type RefineSubmit = { text: string; aiRequestId?: string };
export type RefinePanelHandle = { clear: () => void };

/**
 * Beta "refine" (TODO 8.2): "Ret listen" under the review list – a text field and "Ret med
 * stemme". Voice is transcribed first (POST /api/log/transcribe), and the correction is sent
 * with that row's aiRequestId, so a spoken correction counts as ONE AI request (as on web).
 */
export const RefinePanel = forwardRef<
  RefinePanelHandle,
  { busy: boolean; onRefine: (submit: RefineSubmit) => void }
>(function RefinePanel({ busy, onRefine }, ref) {
  const { api } = useSession();
  const recorder = useVoiceRecorder();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useImperativeHandle(ref, () => ({
    clear() {
      setText('');
      setError(null);
    },
  }));

  const recording = recorder.state === 'recording';
  const working = busy || transcribing || recorder.state !== 'idle';

  function submitText() {
    const trimmed = text.trim();
    if (!trimmed) return setError(da.refine.empty);
    if (trimmed.length > REFINE_TEXT_MAX) return setError(da.refine.tooLong);
    setError(null);
    onRefine({ text: trimmed });
  }

  async function toggleVoice() {
    if (recording) {
      haptic.light();
      return void recorder.stop();
    }
    if (recorder.state !== 'idle' || busy || transcribing) return;
    setError(null);
    haptic.light();
    const problem = await recorder.start(async (outcome) => {
      if (!alive.current) return;
      if (!outcome.ok) {
        setError(
          {
            tooBig: da.aiLog.voice.tooBig,
            empty: da.aiLog.voice.emptyRecording,
            failed: da.aiLog.voice.micFailed,
          }[outcome.reason],
        );
        return;
      }
      setTranscribing(true);
      try {
        const res = await api.transcribe(audioFile(outcome.uri));
        if (!alive.current) return;
        const spoken = res.transcript.trim().slice(0, REFINE_TEXT_MAX);
        setText(spoken);
        if (!spoken) return setError(da.aiLog.voice.emptyTranscript);
        onRefine({ text: spoken, aiRequestId: res.aiRequestId });
      } catch (err) {
        if (alive.current) setError(errorInfo(err).message);
      } finally {
        deleteFile(outcome.uri);
        if (alive.current) setTranscribing(false);
      }
    });
    if (problem && alive.current) {
      setError(problem.kind === 'denied' ? da.aiLog.voice.denied : da.aiLog.voice.micFailed);
    }
  }

  const step = recording
    ? da.aiLog.steps.listening
    : transcribing || recorder.state === 'stopping'
      ? da.aiLog.steps.transcribing
      : busy
        ? da.refine.working
        : '';

  return (
    <Card gap={SPACE.m} testID="refine-panel">
      <T variant="heading" accessibilityRole="header">
        {da.refine.title}
      </T>
      <TextField
        label={da.refine.label}
        placeholder={da.refine.placeholder}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={REFINE_TEXT_MAX}
        editable={!working}
        error={error}
        testID="refine-text"
      />
      <StepText text={step} />
      <View style={styles.buttons}>
        <Button
          label={da.refine.submit}
          icon="pencil"
          onPress={submitText}
          disabled={working}
          busy={busy}
          testID="refine-submit"
        />
        <Button
          label={recording ? da.refine.stopVoice : da.refine.voice}
          icon={recording ? 'stop' : 'mic'}
          variant="secondary"
          onPress={() => void toggleVoice()}
          disabled={busy || transcribing || recorder.state === 'stopping'}
          testID="refine-voice"
        />
      </View>
    </Card>
  );
});

/** Shown above the list after a correction: what changed, and "Fortryd". */
export function RefineStatus({ lines, onUndo }: { lines: string[]; onUndo: (() => void) | null }) {
  if (!lines.length) return null;
  return (
    <Alert
      tone="info"
      testID="refine-status"
      actions={
        onUndo ? (
          <Button label={da.refine.undo} icon="refresh" variant="quiet" onPress={onUndo} />
        ) : undefined
      }
    >
      {lines.join('\n')}
    </Alert>
  );
}

const styles = StyleSheet.create({
  buttons: { gap: SPACE.s },
});
