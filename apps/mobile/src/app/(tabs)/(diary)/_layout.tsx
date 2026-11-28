import { Stack } from 'expo-router';
import { headerOptions } from '@/lib/nav';
import { useTheme } from '@/theme/use-theme';

/** The tab's own native stack: large title on the root, system back + edge swipe below it. */
export default function TabStackLayout() {
  const { colors } = useTheme();
  return <Stack screenOptions={headerOptions(colors)} />;
}
