import { router } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { Pressable, StyleSheet } from 'react-native';
import { Icon } from '@/components/icon';
import { T } from '@/components/ui';
import { da } from '@/i18n/da';
import { logParamsForDiary } from '@/lib/diary-date-store';
import { haptic } from '@/lib/haptics';
import { SPACE } from '@/theme/tokens';
import { useQuickActions } from '@/lib/quick-actions';
import { useTheme } from '@/theme/use-theme';

/**
 * Native tabs (DESIGN-APP.md "Tabs"): a real UITabBarController with Liquid Glass on iOS 26.
 * I dag · Historik · Søg · Indstillinger; each tab has
 * its own native stack with a large title. URLs stay /, /history, /search and /settings.
 * "Log mad" is not a tab: on iOS 26 it is the tab bar's bottom accessory (above the bar, on
 * every tab), and the diary has it in its navigation bar and as its main button.
 */
export default function TabsLayout() {
  const { colors } = useTheme();
  // Long-press the app icon: Log med stemme · Tag billede · Scan stregkode.
  useQuickActions();
  return (
    <NativeTabs tintColor={colors.accent} minimizeBehavior="onScrollDown">
      <NativeTabs.BottomAccessory>
        <LogAccessory />
      </NativeTabs.BottomAccessory>
      <NativeTabs.Trigger name="(diary)">
        <NativeTabs.Trigger.Label>{da.tabs.diary}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'fork.knife.circle', selected: 'fork.knife.circle.fill' }}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="history">
        <NativeTabs.Trigger.Label>{da.tabs.history}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'chart.bar', selected: 'chart.bar.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="search" role="search">
        <NativeTabs.Trigger.Label>{da.tabs.search}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="magnifyingglass" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>{da.tabs.settings}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'gearshape', selected: 'gearshape.fill' }} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

/** The bottom accessory: mic + "Log mad" (regular), just the mic when the bar is minimised. */
function LogAccessory() {
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={da.tabs.log}
      testID="log-accessory"
      onPress={() => {
        haptic.light();
        // The day the diary shows ("I går" logs to yesterday); voice is /log's default.
        router.push({ pathname: '/log', params: logParamsForDiary() });
      }}
      style={({ pressed }) => [styles.accessory, pressed && styles.pressed]}
    >
      <Icon name="mic" size={18} color={colors.accent} />
      {placement === 'regular' ? (
        <T variant="bodyStrong" tone="accent">
          {da.tabs.log}
        </T>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  accessory: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.s,
    paddingHorizontal: SPACE.l,
  },
  pressed: { opacity: 0.5 },
});
