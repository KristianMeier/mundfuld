import { ActionSheetIOS } from 'react-native';
import { da } from '@/i18n/da';

export type MenuAction = { label: string; destructive?: boolean; onPress: () => void };

/**
 * A short native menu of actions: the iOS action sheet with Annuller. Used for a meal's "…"
 * button and the "Flyt til…" choice; the diary rows also have the system context menu.
 */
export function showActions(title: string, actions: readonly MenuAction[]): void {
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
}
