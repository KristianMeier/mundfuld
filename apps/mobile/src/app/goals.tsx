import { router, useLocalSearchParams } from 'expo-router';
import { DIARY_HREF } from '@/lib/routes';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, View } from 'react-native';
import { Alert, Button, Card, Header, IconWell, Screen, T, TextField } from '@/components/ui';
import { SPACE } from '@/theme/tokens';
import { da } from '@/i18n/da';
import { kcalError, optionalInt, proteinInvalid } from '@/lib/goals';
import { useSession } from '@/lib/session';

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace(DIARY_HREF);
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
      <Screen gap={SPACE.xl}>
        {isOnboarding ? (
          <View style={styles.intro}>
            <IconWell icon="target" size={56} />
            <T variant="title" accessibilityRole="header">
              {da.goals.title}
            </T>
            <T tone="muted">{da.goals.intro}</T>
          </View>
        ) : (
          <Header title={da.goals.editTitle} onBack={leave} backLabel={da.goals.back} />
        )}
        {error ? <Alert>{error}</Alert> : null}
        <Card gap={SPACE.xl}>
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
        </Card>
        <Button label={da.goals.save} icon="check" onPress={save} busy={busy} />
        {isOnboarding ? (
          <Button
            label={da.goals.skip}
            variant="quiet"
            align="center"
            disabled={busy}
            onPress={() => void submit(null, null)}
          />
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  intro: { gap: SPACE.m, paddingTop: SPACE.xl },
});
