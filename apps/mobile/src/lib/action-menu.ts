import { ActionSheetIOS, Alert, Platform } from 'react-native';
import { da } from '@/i18n/da';

export type MenuAction = { label: string; destructive?: boolean; onPress: () => void };

/**
 * A short native menu of actions: the iOS action sheet, an Android dialog (at most two
 * actions + Annuller – Android dialogs have three buttons). Used for a meal's "…" button and
 * the "Flyt til…" choice; the diary rows also have the system context menu (iOS).
 */
export function showActions(title: string, actions: readonly MenuAction[]): void {
  if (Platform.OS === 'ios') {
    const destructive = actions.findIndex((a) => a.destructive);
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: [...actions.map((a) => a.label), da.common.cancel],
        cancelButtonIndex: actions.length,
        ...(destructive >= 0 ? { destructiveButtonIndex: destructive } : {}),
      },
      (i) => actions[i]?.onPress(),
    );
    return;
  }
  // Three actions fill the dialog; a tap outside it (or back) then cancels.
  const buttons = actions.slice(0, 3).map((a) => ({
    text: a.label,
    style: a.destructive ? ('destructive' as const) : ('default' as const),
    onPress: a.onPress,
  }));
  Alert.alert(
    title,
    undefined,
    buttons.length < 3 ? [...buttons, { text: da.common.cancel, style: 'cancel' as const }] : buttons,
    { cancelable: true },
  );
}
