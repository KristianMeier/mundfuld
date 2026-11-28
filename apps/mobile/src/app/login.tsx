import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { BrandScreen } from '@/components/brand-screen';
import { SocialButtons } from '@/components/social-buttons';
import { Alert, Button, T, TextField } from '@/components/ui';
import { da } from '@/i18n/da';
import { looksLikeEmail } from '@/lib/auth-errors';
import { localDateString } from '@/lib/format';
import { useSession } from '@/lib/session';
import { isDemoLogin } from '@mundfuld/shared';

/**
 * Login (DESIGN-APP.md): the brand screen with Sign in with Apple first, then email, and
 * "Prøv uden at oprette konto" below – the same demo flow as typing demo / demo
 * (POST /api/demo/start, 14 days of sample data, deleted after 24 hours).
 */
export default function LoginScreen() {
  const { signIn, startDemo } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  async function demo(showErrorInForm: boolean) {
    setError(null);
    setDemoError(null);
    if (showErrorInForm) setBusy(true);
    else setDemoBusy(true);
    try {
      await startDemo(localDateString());
    } catch (err) {
      const message = err instanceof Error ? err.message : da.common.genericError;
      if (showErrorInForm) setError(message);
      else setDemoError(message);
    } finally {
      setBusy(false);
      setDemoBusy(false);
    }
  }

  async function submit() {
    // demo / demo: a fresh demo user instead of a real account (the app review login).
    if (isDemoLogin(email, password)) return demo(true);
    if (!looksLikeEmail(email)) return setError(da.auth.errors.email);
    if (!password) return setError(da.auth.errors.required);
    setError(null);
    setBusy(true);
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : da.common.genericError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <BrandScreen
      title={da.auth.loginTitle}
      below={
        <>
          {demoError ? <Alert>{demoError}</Alert> : null}
          <Button
            label={demoBusy ? da.auth.demoStarting : da.auth.demoButton}
            icon="sparkles"
            variant="secondary"
            busy={demoBusy}
            disabled={busy}
            onPress={() => void demo(false)}
            testID="demo"
          />
          <T variant="footnote" tone="plateMuted" style={styles.center}>
            {da.auth.demoConsent}
          </T>
        </>
      }
    >
      <SocialButtons />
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
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={submit}
      />
      {error ? <Alert>{error}</Alert> : null}
      <Button label={da.auth.loginButton} onPress={submit} busy={busy} disabled={demoBusy} />
      <Button
        label={da.auth.toSignup}
        variant="quiet"
        align="center"
        onPress={() => router.replace('/signup')}
      />
    </BrandScreen>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
});
