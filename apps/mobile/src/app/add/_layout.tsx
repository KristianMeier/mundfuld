import { Stack } from 'expo-router';
import { headerOptions } from '@/lib/nav';
import { useTheme } from '@/theme/use-theme';

/** The sheet's own native stack: the search list, then the food detail pushed with system back. */
export default function SheetStackLayout() {
  const { colors } = useTheme();
  return <Stack screenOptions={{ ...headerOptions(colors), headerShown: true }} />;
}
