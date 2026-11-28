import { Platform } from 'react-native';
import type { Palette } from '@/theme/tokens';

/**
 * Native-stack header options shared by every stack (DESIGN-APP.md "Stack and headers"):
 * on iOS a transparent bar over the scrolling content (Liquid Glass scroll-edge effect on
 * iOS 26, a material blur before that), accent tint for the back button and bar items, no
 * hairline. On Android a flat Material top app bar on the page colour.
 */
export function headerOptions(colors: Palette) {
  if (Platform.OS === 'ios') {
    const major = Number.parseInt(String(Platform.Version), 10);
    return {
      headerTransparent: true,
      ...(major < 26 ? { headerBlurEffect: 'systemChromeMaterial' as const } : {}),
      headerShadowVisible: false,
      headerLargeTitleShadowVisible: false,
      headerTintColor: colors.accent,
      headerBackButtonDisplayMode: 'minimal' as const,
      contentStyle: { backgroundColor: colors.surface },
    };
  }
  return {
    headerShadowVisible: false,
    headerTintColor: colors.accent,
    headerStyle: { backgroundColor: colors.surface as string },
    headerTitleStyle: { color: colors.ink as string },
    contentStyle: { backgroundColor: colors.surface },
  };
}

