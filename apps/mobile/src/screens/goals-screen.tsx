import { Stack, router, useLocalSearchParams } from 'expo-router';
import { DIARY_HREF } from '@/lib/routes';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Alert, Button, Header, IconWell, Screen, T, TextField } from '@/components/ui';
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
 * never asks for weight, height or age. `sheet`: opened as a sheet (onboarding, the plate),
 * with "Annuller"; otherwise pushed in the Settings stack (system back).
 */
export function GoalsScreen({ sheet = false }: { sheet?: boolean }) {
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
    <>
      <Header title={isOnboarding ? da.goals.onboardingTitle : da.goals.editTitle} />
      {sheet ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button accessibilityLabel={da.goals.cancel} onPress={leave}>
            <Stack.Toolbar.Label>{da.goals.cancel}</Stack.Toolbar.Label>
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
      <Screen gap={SPACE.xl}>
        {isOnboarding ? (
          <View style={styles.intro}>
            <IconWell icon="target" size={64} soft />
            <T variant="title3" accessibilityRole="header" style={styles.center}>
              {da.goals.title}
            </T>
            <T variant="small" tone="muted" style={styles.center}>
              {da.goals.intro}
            </T>
          </View>
        ) : null}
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
    </>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  intro: { gap: SPACE.m, alignItems: 'center', paddingTop: SPACE.m },
});
