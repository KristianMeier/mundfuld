import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { da } from '@/i18n/da';
import { TEXT, font } from '@/theme/type';
import { RADIUS, SPACE } from '@/theme/tokens';

import { useTheme } from '@/theme/use-theme';
import { Icon, type IconName } from './icon';

const ICON_FOR: Record<string, IconName> = {
  index: 'diary',
  history: 'history',
  settings: 'settings',
};

/**
 * The app's tab bar (DESIGN.md): Dagbog · Log mad · Historik · Indstillinger. "Log mad" is
 * the accent pill in the middle; it is not a tab – it pushes /log on top of the tabs.
 */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { colors } = useTheme();
  const items = state.routes.map((route, index) => {
    const focused = index === state.index;
    const options = descriptors[route.key]?.options;
    const label = options?.title ?? route.name;
    const color = focused ? colors.accent : colors.inkMuted;
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: focused }}
        testID={`tab-${route.name}`}
        onPress={() => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        }}
        style={({ pressed }) => [styles.item, pressed && styles.pressed]}
      >
        <Icon
          name={ICON_FOR[route.name] ?? 'diary'}
          size={24}
          color={color}
          strokeWidth={focused ? 2.25 : 1.75}
        />
        <Text
          style={[focused ? TEXT.caption : TEXT.caption, styles.label, { color }]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </Pressable>
    );
  });

  const logButton = (
    <View key="log" style={styles.item}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={da.tabs.log}
        testID="tab-log"
        onPress={() => router.push('/log')}
        style={({ pressed }) => [
          styles.pill,
          { backgroundColor: colors.accent },
          pressed && styles.pressed,
        ]}
      >
        <Icon name="plus" size={20} color={colors.accentInk} strokeWidth={2.5} />
        <Text
          style={[TEXT.caption, styles.pillLabel, { color: colors.accentInk }]}
          numberOfLines={1}
        >
          {da.tabs.log}
        </Text>
      </Pressable>
    </View>
  );

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.surfaceRaised,
          borderTopColor: colors.line,
          paddingBottom: Math.max(insets.bottom, SPACE.s),
        },
        colors.shadow
          ? {
              shadowColor: colors.shadow,
              shadowOpacity: 0.08,
              shadowRadius: 24,
              shadowOffset: { width: 0, height: -8 },
              elevation: 8,
            }
          : null,
      ]}
    >
      <View style={styles.row} accessibilityRole="tablist">
        {[items[0], logButton, ...items.slice(1)]}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: SPACE.s },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: SPACE.s,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 52, gap: 2 },
  label: { textAlign: 'center' },
  pill: {
    minHeight: 52,
    minWidth: 84,
    paddingHorizontal: SPACE.m,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  pillLabel: font(700),
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
});
