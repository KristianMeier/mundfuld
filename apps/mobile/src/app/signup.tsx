import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SocialButtons } from '@/components/social-buttons';
import { BrandScreen } from '@/components/brand-screen';
import { Alert, Button, CheckRow, TextField } from '@/components/ui';
import { da } from '@/i18n/da';
import { MIN_PASSWORD_LENGTH, looksLikeEmail } from '@/lib/auth-errors';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';

type FieldErrors = { name?: string; email?: string; password?: string };

/** Sign-up with the same consent and 18+ checkboxes as the web (SPEC.md F1, 11). */
export default function SignupScreen() {
  const { signUp } = useSession();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [adult, setAdult] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  /** Each problem is shown on its own field; the checkboxes' problems in the alert below. */
  function validate(): { fields: FieldErrors; form: string | null } {
    const fields: FieldErrors = {};
    if (!name.trim()) fields.name = da.auth.errors.nameRequired;
    if (!looksLikeEmail(email)) fields.email = da.auth.errors.email;
    if (password.length < MIN_PASSWORD_LENGTH) fields.password = da.auth.errors.passwordShort;
    const form = !consent
      ? da.auth.errors.consentRequired
      : !adult
        ? da.auth.errors.adultRequired
        : null;
    return { fields, form };
  }

  async function submit() {
    const problems = validate();
    setFieldErrors(problems.fields);
    setError(problems.form);
    if (Object.keys(problems.fields).length || problems.form) return;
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
    <BrandScreen title={da.auth.signupTitle}>
      <SocialButtons consentNote />
      <TextField
        label={da.auth.name}
        value={name}
        onChangeText={setName}
        autoComplete="given-name"
        error={fieldErrors.name ?? null}
      />
      <TextField
        label={da.auth.email}
        value={email}
        onChangeText={setEmail}
        error={fieldErrors.email ?? null}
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
        error={fieldErrors.password ?? null}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
      />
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
        onPress={() => router.replace('/login?form=1')}
      />
      {/* Back to the login screen's three choices (Apple · Opret konto · Prøv uden konto). */}
      <Button
        label={da.auth.backToLogin}
        variant="quiet"
        align="center"
        disabled={busy}
        onPress={() => router.replace('/login')}
        testID="back-to-choices"
      />
    </BrandScreen>
  );
}

const styles = StyleSheet.create({
  checks: { gap: SPACE.s },
});
