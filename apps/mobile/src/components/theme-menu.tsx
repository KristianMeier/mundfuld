import { ListRow } from '@/components/ui';
import { da } from '@/i18n/da';
import { showActions } from '@/lib/action-menu';
import { THEME_OPTIONS, type ThemeMenuProps } from './theme-options';

/**
 * "Tema: System ⌄" (DESIGN-APP.md "Indstillinger"). This file is the fallback for the web
 * preview: a row that opens the action sheet. iOS uses the SwiftUI menu picker
 * (theme-menu.ios.tsx).
 */
export function ThemeMenuRow({ value, onChange }: ThemeMenuProps) {
  return (
    <ListRow
      icon="sun"
      label={da.settings.themeRow}
      value={da.theme[value]}
      accessibilityLabel={da.settings.themeMenuLabel(da.theme[value])}
      chevron={false}
      onPress={() =>
        showActions(
          da.theme.label,
          THEME_OPTIONS.map((o) => ({ label: da.theme[o], onPress: () => onChange(o) })),
        )
      }
      testID="theme-row"
    />
  );
}
