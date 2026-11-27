import type { TextStyle } from 'react-native';

/**
 * Figtree (DESIGN.md "Type"). React Native cannot synthesise weights from one family, so every
 * weight is its own font file (loaded in src/app/_layout.tsx) and text picks the family by
 * weight. Never set `fontWeight` next to these families: Android then falls back to the
 * system font.
 */
export type Weight = 400 | 500 | 600 | 700 | 800;

export const FONT_FILES = {
  400: 'Figtree_400Regular',
  500: 'Figtree_500Medium',
  600: 'Figtree_600SemiBold',
  700: 'Figtree_700Bold',
  800: 'Figtree_800ExtraBold',
} as const satisfies Record<Weight, string>;

export function font(weight: Weight = 400): Pick<TextStyle, 'fontFamily'> {
  return { fontFamily: FONT_FILES[weight] };
}

/** Numbers always line up (tabular figures). */
export const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

export type TextVariant =
  | 'display'
  | 'title'
  | 'heading'
  | 'body'
  | 'bodyStrong'
  | 'small'
  | 'smallStrong'
  | 'caption';

/** The type scale (size / line / weight / tracking); tracking in px from the em values. */
export const TEXT: Record<TextVariant, TextStyle> = {
  display: { ...font(800), fontSize: 40, lineHeight: 44, letterSpacing: -0.8, ...TABULAR },
  title: { ...font(800), fontSize: 28, lineHeight: 34, letterSpacing: -0.56 },
  heading: { ...font(700), fontSize: 18, lineHeight: 24, letterSpacing: -0.18 },
  body: { ...font(400), fontSize: 16, lineHeight: 24 },
  bodyStrong: { ...font(600), fontSize: 16, lineHeight: 22 },
  small: { ...font(500), fontSize: 14, lineHeight: 20 },
  smallStrong: { ...font(600), fontSize: 14, lineHeight: 20 },
  caption: { ...font(500), fontSize: 13, lineHeight: 18 },
};
