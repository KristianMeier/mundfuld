import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { BrandScreen } from '@/components/brand-screen';
import { SocialButtons } from '@/components/social-buttons';
import { Alert, Button, TextField } from '@/components/ui';
import { da } from '@/i18n/da';
import { looksLikeEmail } from '@/lib/auth-errors';
import { confirmDemoStart } from '@/lib/demo-start';
import { localDateString } from '@/lib/format';
import { useSession } from '@/lib/session';
import { isDemoLogin } from '@mundfuld/shared';

/**
 * Login (DESIGN-APP.md "Login / sign-up"): the brand screen opens with three clear choices –
 * "Fortsæt med Apple" (only when configured), "Opret konto" (filled) and "Prøv uden at oprette
 * konto" – plus a plain "Log ind" that reveals the e-mail form. The demo (POST /api/demo/start,
 * 14 days of sample data, deleted after 24 hours) always asks first with the consent text.
 */
export default function LoginScreen() {
  const { signIn, startDemo } = useSession();
  // Sign-up's "Har du allerede en konto? Log ind" opens the form directly (?form=1).
  const params = useLocalSearchParams<{ form?: string }>();
  const [showForm, setShowForm] = useState(params.form === '1');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  async function demo() {
    setError(null);
    if (!(await confirmDemoStart())) return;
    setDemoBusy(true);
    try {
      await startDemo(localDateString());
    } catch (err) {
      setError(err instanceof Error ? err.message : da.common.genericError);
    } finally {
      setDemoBusy(false);
    }
  }

  async function submit() {
    // demo / demo: a fresh demo user instead of a real account (the app review login).
    if (isDemoLogin(email, password)) return demo();
    if (!looksLikeEmail(email)) return setError(da.auth.errors.email);
    if (!password) return setError(da.auth.errors.passwordRequired);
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

  if (!showForm) {
    return (
      <BrandScreen title={da.auth.welcomeTitle}>
        <SocialButtons showOr={false} />
        {error ? <Alert>{error}</Alert> : null}
        <Button
          label={da.auth.signupButton}
          onPress={() => router.replace('/signup')}
          disabled={demoBusy}
          testID="to-signup"
        />
        <Button
          label={demoBusy ? da.auth.demoStarting : da.auth.demoButton}
          icon="sparkles"
          variant="secondary"
          busy={demoBusy}
          onPress={() => void demo()}
          testID="demo"
        />
        <Button
          label={da.auth.loginWithEmail}
          accessibilityLabel={da.auth.loginWithEmailLabel}
          variant="quiet"
          align="center"
          disabled={demoBusy}
          onPress={() => {
            setError(null);
            setShowForm(true);
          }}
          testID="show-login"
        />
      </BrandScreen>
    );
  }

  return (
    <BrandScreen title={da.auth.loginTitle}>
      <TextField
        label={da.auth.email}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        autoFocus
      />
      <TextField
        label={da.auth.password}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={() => void submit()}
      />
      {error ? <Alert>{error}</Alert> : null}
      <Button
        label={da.auth.loginButton}
        onPress={() => void submit()}
        busy={busy || demoBusy}
        testID="login-submit"
      />
      <Button
        label={da.auth.backToChoices}
        variant="quiet"
        align="center"
        disabled={busy || demoBusy}
        onPress={() => {
          setError(null);
          setShowForm(false);
        }}
      />
    </BrandScreen>
  );
}
