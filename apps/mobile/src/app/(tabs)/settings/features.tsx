import { type BetaFeature, type Profile, hasBetaFeature, withBetaFeature } from '@mundfuld/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Switch } from 'react-native';
import { Alert, Header, ListGroup, ListRow, Screen } from '@/components/ui';
import { da } from '@/i18n/da';
import { ApiError } from '@/lib/api';
import { EXTRA_FEATURE_ICONS, switchableExtraFeatures } from '@/lib/extra-features';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const EMPTY_PROFILE: Profile = {
  kcalTarget: null,
  proteinGTarget: null,
  autoSendTranscript: false,
  betaFeatures: [],
};

/**
 * Indstillinger → "Ekstra funktioner": one switch per optional feature (internally the beta
 * features; PATCH /api/profile { betaFeatures } replaces the whole list). A switch is its own
 * feedback – no "Gemt" message; on an error it springs back and the error is shown.
 */
export default function ExtraFeaturesScreen() {
  const { api } = useSession();
  const { colors } = useTheme();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      api
        .getProfile()
        .then((p) => alive && setProfile(p))
        .catch((err: unknown) => alive && setError(messageOf(err)));
      return () => {
        alive = false;
      };
    }, [api]),
  );

  async function toggle(feature: BetaFeature, value: boolean) {
    const before = profile;
    const betaFeatures = withBetaFeature(profile?.betaFeatures ?? [], feature, value);
    setProfile({ ...EMPTY_PROFILE, ...profile, betaFeatures });
    setSaving(true);
    setError(null);
    try {
      const res = await api.patchProfile({ betaFeatures });
      setProfile(res.profile);
    } catch (err) {
      setProfile(before);
      setError(messageOf(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Header title={da.beta.title} />
      <Screen gap={SPACE.xxl}>
        {error ? <Alert>{error}</Alert> : null}
        <ListGroup footer={da.beta.hint}>
          {switchableExtraFeatures().map((f) => {
            const on = hasBetaFeature(profile, f);
            const disabled = saving || profile === null;
            return (
              <ListRow
                key={f}
                icon={EXTRA_FEATURE_ICONS[f]}
                label={da.beta.features[f].title}
                sublabel={da.beta.features[f].description}
                right={
                  <Switch
                    accessibilityLabel={da.beta.features[f].title}
                    accessibilityHint={da.beta.features[f].description}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: on, disabled }}
                    value={on}
                    disabled={disabled}
                    onValueChange={(v) => void toggle(f, v)}
                    trackColor={{ true: colors.accent, false: colors.surfaceSunken }}
                    testID={`beta-${f}`}
                  />
                }
              />
            );
          })}
        </ListGroup>
      </Screen>
    </>
  );
}

function messageOf(err: unknown): string {
  return err instanceof ApiError ? err.message : da.common.genericError;
}
