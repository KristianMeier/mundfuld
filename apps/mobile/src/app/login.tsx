import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SocialButtons } from '@/components/social-buttons';
import { Alert, BrandMark, Button, Card, Screen, T, TextField } from '@/components/ui';
import { da } from '@/i18n/da';
import { looksLikeEmail } from '@/lib/auth-errors';
import { localDateString } from '@/lib/format';
import { useSession } from '@/lib/session';
import { isDemoLogin } from '@mundfuld/shared';
import { SPACE } from '@/theme/tokens';

export default function LoginScreen() {
  const { signIn, startDemo } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    // demo / demo: a fresh demo user instead of a real account (the app review login).
    if (isDemoLogin(email, password)) {
      setError(null);
      setBusy(true);
      try {
        await startDemo(localDateString());
      } catch (err) {
        setError(err instanceof Error ? err.message : da.common.genericError);
      } finally {
        setBusy(false);
      }
      return;
    }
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
    <Screen bare gap={SPACE.xl}>
      <View style={styles.brand}>
        <BrandMark size={72} />
        <T variant="title" style={styles.center}>
          {da.appName}
        </T>
        <T tone="muted" style={styles.center}>
          {da.tagline}
        </T>
      </View>
      <SocialButtons />
      <Card gap={SPACE.l}>
        <T variant="heading" accessibilityRole="header">
          {da.auth.loginTitle}
        </T>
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
        <Button label={da.auth.loginButton} onPress={submit} busy={busy} />
      </Card>
      <Button
        label={da.auth.toSignup}
        variant="quiet"
        align="center"
        accessibilityRole="link"
        onPress={() => router.replace('/signup')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: 'center', gap: SPACE.s, paddingTop: SPACE.xxxl, paddingBottom: SPACE.s },
  center: { textAlign: 'center' },
});
