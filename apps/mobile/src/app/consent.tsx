import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BrandScreen } from '@/components/brand-screen';
import { Alert, Button, CheckRow, T } from '@/components/ui';
import { da } from '@/i18n/da';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';

/**
 * A Google/Apple user never saw the sign-up form, so they give the same consent and 18+
 * confirmation here (same texts as sign-up) before the app opens. "Log ud" leaves instead.
 * The root layout shows only this screen while `user.needsConsent` is true. Same brand screen
 * as login and sign-up (DESIGN-APP.md "Login / sign-up").
 */
export default function ConsentScreen() {
  const { acceptConsent, signOut } = useSession();
  const [consent, setConsent] = useState(false);
  const [adult, setAdult] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!consent) return setError(da.auth.errors.consentRequired);
    if (!adult) return setError(da.auth.errors.adultRequired);
    setError(null);
    setBusy(true);
    try {
      await acceptConsent();
    } catch (err) {
      setError(err instanceof Error ? err.message : da.common.genericError);
      setBusy(false);
    }
  }

  return (
    <BrandScreen title={da.auth.consentTitle} testID="consent-screen">
      <T tone="muted">{da.auth.consentIntro}</T>
      <View style={styles.checks}>
        <CheckRow label={da.auth.consent} checked={consent} onChange={setConsent} />
        <CheckRow label={da.auth.adult} checked={adult} onChange={setAdult} />
        <Button
          label={da.auth.privacyLink}
          icon="shield"
          variant="quiet"
          accessibilityRole="link"
          onPress={() => void WebBrowser.openBrowserAsync(da.settings.privacyUrl)}
        />
      </View>
      {error ? <Alert>{error}</Alert> : null}
      <Button label={da.auth.consentButton} onPress={submit} busy={busy} />
      <Button
        label={da.auth.logout}
        variant="quiet"
        align="center"
        disabled={busy}
        onPress={() => void signOut()}
      />
    </BrandScreen>
  );
}

const styles = StyleSheet.create({
  checks: { gap: SPACE.s },
});
