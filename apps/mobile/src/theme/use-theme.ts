import { useColorScheme } from 'react-native';
import { type Palette, dark, light } from './tokens';

/**
 * Follows the phone's light/dark setting. The in-app "System/Lys/Mørk" choice (SPEC.md 14.1)
 * comes with settings in M11 step 4.
 */
export function useTheme(): { colors: Palette; scheme: 'light' | 'dark' } {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { colors: scheme === 'dark' ? dark : light, scheme };
}
