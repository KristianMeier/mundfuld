import type { ThemePreference } from '@/theme/use-theme';

/** Shared by theme-menu.tsx (web preview) and theme-menu.ios.tsx (SwiftUI menu picker). */
export const THEME_OPTIONS: readonly ThemePreference[] = ['system', 'light', 'dark'];

export type ThemeMenuProps = {
  value: ThemePreference;
  onChange: (value: ThemePreference) => void;
};
