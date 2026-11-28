import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withEntitlementsPlist } from 'expo/config-plugins';

/**
 * app.json plus the parts of "Fortsæt med Google/Apple" that must stay out of a build until
 * the keys exist (docs/social-login-setup.md):
 * - Google Sign-In's config plugin refuses to run without an iOS URL scheme, which is the iOS
 *   client id reversed. Added only when EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID is set.
 * - Sign in with Apple's entitlement (`ios.usesAppleSignIn`) and plugin only when
 *   EXPO_PUBLIC_APPLE_SIGN_IN=true, so an iOS build never asks for a capability that is not
 *   enabled on the App ID yet.
 * Set the variables in EAS (environment variables for the build profile) or apps/mobile/.env.local.
 */
export function googleIosUrlScheme(iosClientId: string | undefined): string | undefined {
  const id = (iosClientId ?? '').trim();
  const suffix = '.apps.googleusercontent.com';
  if (!id.endsWith(suffix)) return undefined;
  return `com.googleusercontent.apps.${id.slice(0, -suffix.length)}`;
}

export function withSocialLogin(config: ExpoConfig, env: NodeJS.ProcessEnv): ExpoConfig {
  const plugins = [...(config.plugins ?? [])];
  const scheme = googleIosUrlScheme(env['EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID']);
  if (scheme) plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme: scheme }]);
  const apple = (env['EXPO_PUBLIC_APPLE_SIGN_IN'] ?? '').trim().toLowerCase() === 'true';
  if (apple) plugins.push('expo-apple-authentication');
  const result: ExpoConfig = {
    ...config,
    ios: { ...config.ios, ...(apple ? { usesAppleSignIn: true } : {}) },
    plugins,
  };
  // SDK 58 applies an installed module's config plugin automatically, so expo-apple-authentication
  // adds the Sign in with Apple entitlement even when it is not listed. Strip it while Apple
  // sign-in is off: the App ID's provisioning profile does not have the capability yet.
  return apple
    ? result
    : withEntitlementsPlist(result, (c) => {
        delete c.modResults['com.apple.developer.applesignin'];
        return c;
      });
}

export default ({ config }: ConfigContext): ExpoConfig =>
  withSocialLogin(config as ExpoConfig, process.env);
