import { type Meal, PARSE_TEXT_MAX, type ParseResult } from '@mundfuld/shared';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Alert, Body, Button, TextField } from '@/components/ui';
import { da } from '@/i18n/da';
import { localTimeString } from '@/lib/format';
import { useSession } from '@/lib/session';
import { errorInfo } from './parts';

type Props = {
  text: string;
  onTextChange: (t: string) => void;
  meal: Meal;
  onParsed: (result: ParseResult) => void;
  onBusyChange?: (busy: boolean) => void;
};

/** "Skriv" (SPEC.md F4): text → POST /api/log/parse (JSON) → review. */
export function TextPanel({ text, onTextChange, meal, onParsed, onBusyChange }: Props) {
  const { api } = useSession();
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
    const trimmed = text.trim();
    if (!trimmed) return setError(da.log.empty);
    if (trimmed.length > PARSE_TEXT_MAX) return setError(da.log.tooLong);
    setError(null);
    setBusy(true);
    try {
      const res = await api.parseText({ text: trimmed, meal, localTime: localTimeString() });
      if (alive.current) onParsed(res);
    } catch (err) {
      if (alive.current) setError(errorInfo(err).message);
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  return (
    <View style={styles.panel}>
      <TextField
        label={da.log.textLabel}
        hint={da.log.textHint}
        placeholder={da.log.textPlaceholder}
        value={text}
        onChangeText={onTextChange}
        multiline
        maxLength={PARSE_TEXT_MAX}
        style={styles.textarea}
        testID="log-text"
      />
      {busy ? <Body muted>{da.log.working}</Body> : null}
      {error ? <Alert>{error}</Alert> : null}
      <Button label={da.log.submit} onPress={() => void find()} busy={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 16 },
  textarea: { minHeight: 120, paddingTop: 12, textAlignVertical: 'top' },
});
