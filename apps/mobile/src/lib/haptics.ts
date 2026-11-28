import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/**
 * Haptics (DESIGN-APP.md "Haptics"): selection on segmented changes, light impact on mic
 * start/stop and a found barcode, success on save, warning before a destructive confirm.
 * Fire and forget – a phone without a haptic engine (or the web) simply does nothing.
 */
function run(p: () => Promise<void>) {
  if (Platform.OS === 'web') return;
  p().catch(() => undefined);
}

export const haptic = {
  selection: () => run(() => Haptics.selectionAsync()),
  light: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
