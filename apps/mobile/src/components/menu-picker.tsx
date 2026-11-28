import { Host, Picker, Text } from '@expo/ui/swift-ui';
import { disabled as disabledModifier, pickerStyle, tag, tint } from '@expo/ui/swift-ui/modifiers';
import { Platform, StyleSheet, View } from 'react-native';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/use-theme';
import { ChipGroup, type Option } from './ui';

/**
 * A native menu button for one choice (DESIGN-APP.md "meal chosen with a native menu button",
 * "unit menu"): SwiftUI's `Picker` in the `menu` style, which shows the current value with
 * a chevron ("Frokost ⌃⌄") and opens a system menu with a checkmark on the chosen item.
 * The web preview (screenshots only) draws chips instead. Jest replaces this component with
 * radio buttons (jest/native-mocks.js), so tests choose options by name.
 */
export function MenuPicker<V extends string>({
  options,
  value,
  onChange,
  label,
  disabled,
  testID,
}: {
  options: readonly Option<V>[];
  value: V;
  onChange: (v: V) => void;
  /** The accessible name (VoiceOver reads "Måltid, Frokost, pop-up-knap"). */
  label: string;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  if (Platform.OS === 'web') {
    return (
      <ChipGroup options={options} value={value} onChange={onChange} label={label} showLabel={false} />
    );
  }
  return (
    <View style={styles.wrap} testID={testID}>
      <Host matchContents>
        <Picker
          label={label}
          selection={value}
          onSelectionChange={(next: string | number | null) => {
            if (typeof next !== 'string' || next === value) return;
            haptic.selection();
            onChange(next as V);
          }}
          modifiers={[
            pickerStyle('menu'),
            tint(colors.accent),
            ...(disabled ? [disabledModifier(true)] : []),
          ]}
        >
          {options.map((o) => (
            <Text key={o.value} modifiers={[tag(o.value)]}>
              {o.label}
            </Text>
          ))}
        </Picker>
      </Host>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
