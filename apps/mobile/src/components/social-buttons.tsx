import * as AppleAuthentication from 'expo-apple-authentication';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { SocialProvider } from '@mundfuld/shared';
import { da } from '@/i18n/da';
import { SOCIAL_CONFIG, type SocialConfig } from '@/lib/config';
import { nativeSocial } from '@/lib/native-social';
import { useSession } from '@/lib/session';
import { type NativeSocial, SocialUnavailableError, socialProvidersFor } from '@/lib/social';
import { RADIUS, SPACE } from '@/theme/tokens';
import { TEXT } from '@/theme/type';
import { useTheme } from '@/theme/use-theme';
import { Alert, T, pressedStyle } from './ui';

type Props = {
  /** On sign-up: say that the consent comes on the next screen. */
  consentNote?: boolean;
  /** The "eller" line under the buttons (the login choices screen has none). */
  showOr?: boolean;
  /** Tests pass fakes; the app uses env (EXPO_PUBLIC_…) and the native sheets. */
  config?: SocialConfig;
  native?: NativeSocial;
  platform?: string;
};

/**
 * "Fortsæt med Apple" (iOS only, Apple's own button per the HIG) and "Fortsæt med Google"
 * (Google's white button with the G). Hidden unless their client ids are configured.
 */
export function SocialButtons({
  consentNote = false,
  showOr = true,
  config = SOCIAL_CONFIG,
  native = nativeSocial,
  platform = Platform.OS,
}: Props) {
  const { signInSocial } = useSession();
  const { colors, scheme } = useTheme();
  const wanted = socialProvidersFor(config, platform);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!wanted.apple) return;
    let alive = true;
    AppleAuthentication.isAvailableAsync()
      .then((ok) => alive && setAppleAvailable(ok))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [wanted.apple]);

  const showApple = wanted.apple && appleAvailable;
  if (!showApple && !wanted.google) return null;

  async function start(provider: SocialProvider) {
    setError(null);
    setBusy(provider);
    try {
      const credential = provider === 'google' ? await native.google(config) : await native.apple();
      if (credential) await signInSocial(provider, credential);
    } catch (err) {
      if (err instanceof SocialUnavailableError) setError(da.auth.errors.socialUnavailable);
      else if (err instanceof Error && err.name === 'AuthError') setError(err.message);
      else setError(da.auth.errors.socialFailed);
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.wrap}>
      {error ? <Alert>{error}</Alert> : null}
      {showApple ? (
        <AppleAuthentication.AppleAuthenticationButton
          testID="social-apple"
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={
            scheme === 'dark'
              ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
              : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
          }
          cornerRadius={BUTTON_HEIGHT / 2}
          style={styles.apple}
          onPress={() => void (busy ? undefined : start('apple'))}
        />
      ) : null}
      {wanted.google ? (
        <Pressable
          testID="social-google"
          accessibilityRole="button"
          accessibilityLabel={da.auth.google}
          accessibilityState={{ disabled: busy !== null, busy: busy === 'google' }}
          disabled={busy !== null}
          onPress={() => void start('google')}
          style={(state) => [
            styles.google,
            { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
            busy !== null && styles.disabled,
            pressedStyle(state),
          ]}
        >
          {busy === 'google' ? <ActivityIndicator color={colors.ink} /> : <GoogleG />}
          <Text style={[TEXT.bodyStrong, { color: colors.ink }]}>{da.auth.google}</Text>
        </Pressable>
      ) : null}
      {consentNote ? (
        <T variant="small" tone="muted" testID="social-consent-note">
          {da.auth.socialConsentNote}
        </T>
      ) : null}
      {showOr ? (
        <T tone="muted" style={styles.or} accessible={false}>
          {da.auth.or}
        </T>
      ) : null}
    </View>
  );
}

/** Google's four-colour G (brand guidelines: keep the colours, on a white/neutral button). */
function GoogleG() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48" accessible={false}>
      <Path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <Path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <Path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <Path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </Svg>
  );
}

/** Same height as our capsule buttons (ui.tsx Button); the social buttons are capsules too. */
const BUTTON_HEIGHT = 50;

const styles = StyleSheet.create({
  wrap: { gap: SPACE.m },
  // Apple's button needs an explicit size.
  apple: { width: '100%', height: BUTTON_HEIGHT },
  google: {
    minHeight: BUTTON_HEIGHT,
    borderRadius: RADIUS.pill,
    borderWidth: StyleSheet.hairlineWidth * 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.s,
    paddingHorizontal: SPACE.xl,
  },
  disabled: { opacity: 0.55 },
  or: { textAlign: 'center' },
});
