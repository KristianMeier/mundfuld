import { googleIosUrlScheme, withSocialLogin } from '../../app.config';
import { resolveSocialConfig } from './config';
import { socialProvidersFor } from './social';

const full = resolveSocialConfig({
  googleWebClientId: ' web.apps.googleusercontent.com ',
  googleIosClientId: '123-abc.apps.googleusercontent.com',
  apple: 'true',
});

describe('resolveSocialConfig', () => {
  it('trims ids and treats blanks as unset', () => {
    expect(full.googleWebClientId).toBe('web.apps.googleusercontent.com');
    expect(resolveSocialConfig({ googleWebClientId: '  ', apple: 'yes' })).toEqual({
      googleWebClientId: undefined,
      googleIosClientId: undefined,
      appleEnabled: false,
    });
  });
});

describe('socialProvidersFor', () => {
  it('hides everything without env vars', () => {
    const none = resolveSocialConfig({});
    expect(socialProvidersFor(none, 'ios')).toEqual({ google: false, apple: false });
    expect(socialProvidersFor(none, 'android')).toEqual({ google: false, apple: false });
  });

  it('shows Apple only on iOS and Google on both', () => {
    expect(socialProvidersFor(full, 'ios')).toEqual({ google: true, apple: true });
    expect(socialProvidersFor(full, 'android')).toEqual({ google: true, apple: false });
    expect(socialProvidersFor(full, 'web')).toEqual({ google: false, apple: false });
  });

  it('shows Google on iOS only together with Apple (guideline 4.8)', () => {
    const noApple = resolveSocialConfig({
      googleWebClientId: 'web',
      googleIosClientId: 'ios.apps.googleusercontent.com',
    });
    expect(socialProvidersFor(noApple, 'ios')).toEqual({ google: false, apple: false });
    expect(socialProvidersFor(noApple, 'android').google).toBe(true);
  });

  it('needs the iOS client id for Google on iOS', () => {
    const webOnly = resolveSocialConfig({ googleWebClientId: 'web' });
    expect(socialProvidersFor(webOnly, 'ios').google).toBe(false);
    expect(socialProvidersFor(webOnly, 'android').google).toBe(true);
  });
});

describe('app.config.ts', () => {
  const base = {
    name: 'Mundfuld.app',
    slug: 'mundfuld',
    ios: { bundleIdentifier: 'app.mundfuld' },
    plugins: ['expo-router'],
  };

  it('reverses the iOS client id into the URL scheme', () => {
    expect(googleIosUrlScheme('123-abc.apps.googleusercontent.com')).toBe(
      'com.googleusercontent.apps.123-abc',
    );
    expect(googleIosUrlScheme('nonsense')).toBeUndefined();
    expect(googleIosUrlScheme(undefined)).toBeUndefined();
  });

  it('adds no plugin or entitlement without env vars', () => {
    const config = withSocialLogin(base, {} as NodeJS.ProcessEnv);
    expect(config.plugins).toEqual(['expo-router']);
    expect(config.ios?.usesAppleSignIn).toBeUndefined();
  });

  it('adds Google Sign-In and Sign in with Apple when configured', () => {
    const config = withSocialLogin(base, {
      EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '123-abc.apps.googleusercontent.com',
      EXPO_PUBLIC_APPLE_SIGN_IN: 'true',
    } as unknown as NodeJS.ProcessEnv);
    expect(config.plugins).toEqual([
      'expo-router',
      [
        '@react-native-google-signin/google-signin',
        { iosUrlScheme: 'com.googleusercontent.apps.123-abc' },
      ],
      'expo-apple-authentication',
    ]);
    expect(config.ios).toEqual({ bundleIdentifier: 'app.mundfuld', usesAppleSignIn: true });
  });
});
