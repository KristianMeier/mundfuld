import * as WebBrowser from 'expo-web-browser';
import { Alert } from 'react-native';
import { da } from '@/i18n/da';

/**
 * Asks before a demo starts (the button and demo / demo in the login form): the demo consent
 * text in a native alert with "Start demo" / "Annuller" and "Læs privatlivspolitikken"
 * (opens the policy; the demo is not started). Resolves true only for "Start demo".
 */
export function confirmDemoStart(): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(da.auth.demoAlertTitle, da.auth.demoConsent, [
      { text: da.common.cancel, style: 'cancel', onPress: () => resolve(false) },
      {
        text: da.auth.privacyLink,
        onPress: () => {
          void WebBrowser.openBrowserAsync(da.settings.privacyUrl);
          resolve(false);
        },
      },
      { text: da.auth.demoStart, isPreferred: true, onPress: () => resolve(true) },
    ]);
  });
}
