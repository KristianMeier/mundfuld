import { useWindowDimensions } from 'react-native';

/** From this Dynamic Type scale on, side-by-side layouts stack vertically (accessibility sizes). */
export const LARGE_TEXT_SCALE = 1.6;

/**
 * True at the large accessibility text sizes (fontScale ≥ 1.6): rows that put a label and a
 * value or a picker and a button side by side should stack them instead, so nothing is cut off.
 * Follows the setting live (useWindowDimensions updates when the user changes it).
 */
export function useLargeText(): boolean {
  return useWindowDimensions().fontScale >= LARGE_TEXT_SCALE;
}
