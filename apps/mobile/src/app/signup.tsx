import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Alert, Button, CheckRow, Logo, Screen, TextField, Title } from '@/components/ui';
import { da } from '@/i18n/da';
import { MIN_PASSWORD_LENGTH, looksLikeEmail } from '@/lib/auth-errors';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme/use-theme';

/** Sign-up with the same consent and 18+ checkboxes as the web (SPEC.md F1, 11). */
export default function SignupScreen() {
  const { signUp } = useSession();
  const { colors } = useTheme();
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
    <Screen>
      <Logo />
      <Title>{da.auth.signupTitle}</Title>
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
      <CheckRow label={da.auth.consent} checked={consent} onChange={setConsent} />
      <CheckRow label={da.auth.adult} checked={adult} onChange={setAdult} />
      {error ? <Alert>{error}</Alert> : null}
      <Button label={da.auth.signupButton} onPress={submit} busy={busy} />
      <Link href="/login" replace>
        <Text style={[styles.link, { color: colors.accent }]}>{da.auth.toLogin}</Text>
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  link: { fontSize: 16, fontWeight: '600', paddingVertical: 12 },
});
