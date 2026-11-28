import { type Meal, PARSE_TEXT_MAX, type ParseResult } from '@mundfuld/shared';
import { useEffect, useRef, useState } from 'react';
import { InputAccessoryView, Platform, StyleSheet, View } from 'react-native';
import { Alert, Button, TextField } from '@/components/ui';
import { da } from '@/i18n/da';
import { localTimeString } from '@/lib/format';
import { isNetworkError } from '@/lib/offline-queue';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { StepText, errorInfo } from './parts';

/** The keyboard toolbar with "Find maden" (DESIGN-APP.md "Skriv"). */
export const TEXT_ACCESSORY_ID = 'log-text-accessory';

type Props = {
  text: string;
  onTextChange: (t: string) => void;
  meal: Meal;
  onParsed: (result: ParseResult) => void;
  onBusyChange?: (busy: boolean) => void;
  /**
   * Beta "offline": called with the text when the phone has no net; resolves true when it was
   * queued (the screen then shows "Gemt – sendes, når du er online").
   */
  onOffline?: (text: string) => Promise<boolean>;
};

/**
 * "Skriv" (SPEC.md F4): text → POST /api/log/parse (JSON) → review. The field opens with the
 * keyboard up and "Find maden" sits in the keyboard's toolbar as well as below the field.
 */
export function TextPanel({ text, onTextChange, meal, onParsed, onBusyChange, onOffline }: Props) {
  const { api } = useSession();
  const { colors } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  async function find() {
    if (busy) return;
    const trimmed = text.trim();
    if (!trimmed) return setError(da.log.empty);
    if (trimmed.length > PARSE_TEXT_MAX) return setError(da.log.tooLong);
    setError(null);
    setBusy(true);
    try {
      const res = await api.parseText({ text: trimmed, meal, localTime: localTimeString() });
      if (alive.current) onParsed(res);
    } catch (err) {
      if (onOffline && isNetworkError(err) && (await onOffline(trimmed))) return;
      if (alive.current) setError(errorInfo(err).message);
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  const ios = Platform.OS === 'ios';
  return (
    <View style={styles.panel}>
      <TextField
        label={da.log.textLabel}
        hint={da.log.textHint}
        placeholder={da.log.textPlaceholder}
        value={text}
        onChangeText={onTextChange}
        multiline
        autoFocus
        maxLength={PARSE_TEXT_MAX}
        {...(ios ? { inputAccessoryViewID: TEXT_ACCESSORY_ID } : {})}
        testID="log-text"
      />
      {busy ? <StepText text={da.log.working} /> : null}
      {error ? <Alert>{error}</Alert> : null}
      <Button label={da.log.submit} icon="sparkles" onPress={() => void find()} busy={busy} />
      {ios ? (
        <InputAccessoryView nativeID={TEXT_ACCESSORY_ID} backgroundColor={colors.surface}>
          <View style={styles.accessory}>
            <Button
              label={da.log.submit}
              icon="sparkles"
              compact
              align="center"
              onPress={() => void find()}
              busy={busy}
              accessibilityLabel={da.log.submitKeyboard}
              testID="keyboard-find"
            />
          </View>
        </InputAccessoryView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 16 },
  accessory: { paddingHorizontal: SPACE.l, paddingVertical: SPACE.s, alignItems: 'flex-end' },
});
