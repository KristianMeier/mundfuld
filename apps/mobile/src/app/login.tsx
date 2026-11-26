import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Alert, Body, Button, Logo, Screen, TextField, Title } from '@/components/ui';
import { da } from '@/i18n/da';
import { looksLikeEmail } from '@/lib/auth-errors';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme/use-theme';

export default function LoginScreen() {
  const { signIn } = useSession();
  const { colors } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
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
    <Screen>
      <Logo />
      <Title>{da.auth.loginTitle}</Title>
      <Body muted>{da.tagline}</Body>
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
      <Link href="/signup" replace>
        <Text style={[styles.link, { color: colors.accent }]}>{da.auth.toSignup}</Text>
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  link: { fontSize: 16, fontWeight: '600', paddingVertical: 12 },
});
