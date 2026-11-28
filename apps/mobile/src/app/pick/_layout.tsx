import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { cancelPick } from '@/lib/pick-store';
import { headerOptions } from '@/lib/nav';
import { useTheme } from '@/theme/use-theme';

/**
 * "Vælg vare": the sheet's own native stack – the search list, then the food detail pushed with
 * system back. Leaving the sheet without choosing (swipe down / Annuller) drops the handler.
 */
export default function PickStackLayout() {
  const { colors } = useTheme();
  useEffect(() => () => cancelPick(), []);
  return <Stack screenOptions={{ ...headerOptions(colors), headerShown: true }} />;
}
