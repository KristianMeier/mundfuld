import type { SocialConfig } from './config';
import { type NativeSocial, type SocialCredential, SocialUnavailableError } from './social';

type GoogleModule = typeof import('@react-native-google-signin/google-signin');
type AppleModule = typeof import('expo-apple-authentication');

/**
 * The Google module registers its native part when it is imported and throws in Expo Go, so
 * it is only loaded when the user taps the button (and the button only exists when the client
 * ids are set). Needs a development or store build.
 */
function loadGoogle(): GoogleModule {
  try {
    return require('@react-native-google-signin/google-signin') as GoogleModule;
  } catch {
    throw new SocialUnavailableError();
  }
}

let configuredFor: string | null = null;

export const nativeSocial: NativeSocial = {
  async google(config: SocialConfig): Promise<SocialCredential | null> {
    const { GoogleSignin, isCancelledResponse, isErrorWithCode, isSuccessResponse, statusCodes } =
      loadGoogle();
    const key = `${config.googleWebClientId}|${config.googleIosClientId}`;
    if (configuredFor !== key) {
      // webClientId makes Google issue the ID token for our server (aud = web client id).
      GoogleSignin.configure({
        ...(config.googleWebClientId ? { webClientId: config.googleWebClientId } : {}),
        ...(config.googleIosClientId ? { iosClientId: config.googleIosClientId } : {}),
      });
      configuredFor = key;
    }
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const response = await GoogleSignin.signIn();
      if (isCancelledResponse(response)) return null;
      if (!isSuccessResponse(response) || !response.data.idToken) {
        throw new Error('Google returned no ID token');
      }
      return { token: response.data.idToken };
    } catch (err) {
      if (isErrorWithCode(err) && err.code === statusCodes.SIGN_IN_CANCELLED) return null;
      throw err;
    }
  },

  async apple(): Promise<SocialCredential | null> {
    const Apple = require('expo-apple-authentication') as AppleModule;
    try {
      const credential = await Apple.signInAsync({
        requestedScopes: [
          Apple.AppleAuthenticationScope.FULL_NAME,
          Apple.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!credential.identityToken) throw new Error('Apple returned no identity token');
      const firstName = credential.fullName?.givenName ?? undefined;
      const lastName = credential.fullName?.familyName ?? undefined;
      return {
        token: credential.identityToken,
        ...(firstName || lastName
          ? {
              user: {
                name: {
                  ...(firstName ? { firstName } : {}),
                  ...(lastName ? { lastName } : {}),
                },
              },
            }
          : {}),
      };
    } catch (err) {
      if ((err as { code?: string } | null)?.code === 'ERR_REQUEST_CANCELED') return null;
      throw err;
    }
  },
};
