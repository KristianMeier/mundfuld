import { Host, Picker, Text } from '@expo/ui/swift-ui';
import { labelsHidden, pickerStyle, tag, tint } from '@expo/ui/swift-ui/modifiers';
import { ListRow } from '@/components/ui';
import { da } from '@/i18n/da';
import { haptic } from '@/lib/haptics';
import { type ThemePreference, useTheme } from '@/theme/use-theme';
import { THEME_OPTIONS, type ThemeMenuProps } from './theme-options';

function isPreference(v: unknown): v is ThemePreference {
  return v === 'system' || v === 'light' || v === 'dark';
}

/**
 * "Tema: System ⌄" (DESIGN-APP.md "Indstillinger"): a settings row whose trailing value is
 * SwiftUI's menu picker (`Picker` + `pickerStyle('menu')` from @expo/ui, already in the
 * build for the widget) – tapping it opens the system menu with System/Lys/Mørk.
 */
export function ThemeMenuRow({ value, onChange }: ThemeMenuProps) {
  const { colors, scheme } = useTheme();
  return (
    <ListRow
      icon="sun"
      label={da.settings.themeRow}
      testID="theme-row"
      right={
        <Host matchContents colorScheme={scheme} alignment="trailing">
          <Picker
            label={da.theme.label}
            selection={value}
            onSelectionChange={(v) => {
              if (!isPreference(v) || v === value) return;
              haptic.selection();
              onChange(v);
            }}
            modifiers={[pickerStyle('menu'), labelsHidden(), tint(colors.accent)]}
            testID="theme-menu"
          >
            {THEME_OPTIONS.map((o) => (
              <Text key={o} modifiers={[tag(o)]}>
                {da.theme[o]}
              </Text>
            ))}
          </Picker>
        </Host>
      }
    />
  );
}
