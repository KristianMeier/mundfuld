import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SocialButtons } from '@/components/social-buttons';
import { Alert, BrandMark, Button, Card, CheckRow, Screen, T, TextField } from '@/components/ui';
import { da } from '@/i18n/da';
import { MIN_PASSWORD_LENGTH, looksLikeEmail } from '@/lib/auth-errors';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';

/** Sign-up with the same consent and 18+ checkboxes as the web (SPEC.md F1, 11). */
export default function SignupScreen() {
  const { signUp } = useSession();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [adult, setAdult] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function validate(): string | null {
    if (!name.trim()) return da.auth.errors.required;
    if (!looksLikeEmail(email)) return da.auth.errors.email;
    if (password.length < MIN_PASSWORD_LENGTH) return da.auth.errors.passwordShort;
    if (!consent) return da.auth.errors.consentRequired;
    if (!adult) return da.auth.errors.adultRequired;
    return null;
  }

  async function submit() {
    const problem = validate();
    if (problem) return setError(problem);
    setError(null);
    setBusy(true);
    try {
      await signUp({
        name: name.trim(),
        email: email.trim(),
        password,
        healthDataConsent: consent,
        isAdult: adult,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : da.common.genericError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen bare gap={SPACE.xl}>
      <View style={styles.brand}>
        <BrandMark size={56} />
        <T variant="title" accessibilityRole="header" style={styles.center}>
          {da.auth.signupTitle}
        </T>
        <T tone="muted" style={styles.center}>
          {da.tagline}
        </T>
      </View>
      <SocialButtons consentNote />
      <Card gap={SPACE.l}>
        <TextField
          label={da.auth.name}
          value={name}
          onChangeText={setName}
          autoComplete="given-name"
        />
        <TextField
          label={da.auth.email}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="username"
        />
        <TextField
          label={da.auth.password}
          hint={da.auth.passwordHint}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
        />
      </Card>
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
      <Button label={da.auth.signupButton} onPress={submit} busy={busy} />
      <Button
        label={da.auth.toLogin}
        variant="quiet"
        align="center"
        accessibilityRole="link"
        onPress={() => router.replace('/login')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: 'center', gap: SPACE.s, paddingTop: SPACE.xl },
  center: { textAlign: 'center' },
  checks: { gap: SPACE.s },
});
