import { useWindowDimensions } from 'react-native';

/** From this Dynamic Type scale (the accessibility sizes) side-by-side layouts stack. */
export const LARGE_TEXT_SCALE = 1.6;

/** True at the accessibility text sizes (fontScale ≥ 1.6): rows stack instead of sitting side by side. */
export function useLargeText(): boolean {
  return useWindowDimensions().fontScale >= LARGE_TEXT_SCALE;
}
