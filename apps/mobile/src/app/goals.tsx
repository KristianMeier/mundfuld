import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, StyleSheet } from 'react-native';
import { Alert, Body, Button, Screen, TextField, Title } from '@/components/ui';
import { da } from '@/i18n/da';
import { kcalError, optionalInt, proteinInvalid } from '@/lib/goals';
import { useSession } from '@/lib/session';

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/**
 * Optional daily targets (F1): kcal 1.200–6.000 and protein 20–400 g, PUT /api/profile.
 * `?onboarding=1` (first visit after sign-up) shows the intro and "Spring over". Mundfuld
 * never asks for weight, height or age.
 */
export default function GoalsScreen() {
  const { api } = useSession();
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const isOnboarding = onboarding === '1';
  const [kcalText, setKcalText] = useState('');
  const [proteinText, setProteinText] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .getProfile()
      .then((p) => {
        if (!alive || !p) return;
        // Only prefill fields the user has not started typing in.
        setKcalText((t) => t || (p.kcalTarget !== null ? String(p.kcalTarget) : ''));
        setProteinText((t) => t || (p.proteinGTarget !== null ? String(p.proteinGTarget) : ''));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api]);

  const kcal = optionalInt(kcalText);
  const protein = optionalInt(proteinText);
  const kErr = kcalError(kcal);
  const pErr = proteinInvalid(protein);

  async function submit(kcalTarget: number | null, proteinGTarget: number | null) {
    setBusy(true);
    setError(null);
    try {
      await api.saveGoals({ kcalTarget, proteinGTarget });
      leave();
    } catch (err) {
      setError(err instanceof Error ? err.message : da.common.genericError);
      setBusy(false);
    }
  }

  function save() {
    if (kErr || pErr) return setShowErrors(true);
    void submit(kcal ?? null, protein ?? null);
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.flex}>
      <Screen>
        {!isOnboarding ? (
          <Button label={`← ${da.goals.back}`} variant="secondary" onPress={leave} />
        ) : null}
        <Title>{isOnboarding ? da.goals.title : da.goals.editTitle}</Title>
        {isOnboarding ? <Body muted>{da.goals.intro}</Body> : null}
        {error ? <Alert>{error}</Alert> : null}
        <TextField
          label={da.goals.kcal}
          hint={da.goals.kcalHint}
          value={kcalText}
          onChangeText={setKcalText}
          keyboardType="number-pad"
          returnKeyType="next"
          error={showErrors && kErr ? da.goals.errors[kErr] : null}
        />
        <TextField
          label={da.goals.protein}
          hint={da.goals.proteinHint}
          value={proteinText}
          onChangeText={setProteinText}
          keyboardType="number-pad"
          returnKeyType="done"
          onSubmitEditing={save}
          error={showErrors && pErr ? da.goals.errors.protein : null}
        />
        <Button label={da.goals.save} onPress={save} busy={busy} />
        {isOnboarding ? (
          <Button
            label={da.goals.skip}
            variant="secondary"
            disabled={busy}
            onPress={() => void submit(null, null)}
          />
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
