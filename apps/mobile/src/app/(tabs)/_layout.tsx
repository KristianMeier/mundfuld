import { Tabs } from 'expo-router/js-tabs';
import { TabBar } from '@/components/tab-bar';
import { da } from '@/i18n/da';
import { useTheme } from '@/theme/use-theme';

/** Dagbog · (Log mad) · Historik · Indstillinger. URLs stay /, /history and /settings. */
export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.surface } }}
    >
      <Tabs.Screen name="index" options={{ title: da.tabs.diary }} />
      <Tabs.Screen name="history" options={{ title: da.tabs.history }} />
      <Tabs.Screen name="settings" options={{ title: da.tabs.settings }} />
    </Tabs>
  );
}
