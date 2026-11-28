import { Platform, type TextStyle } from 'react-native';

/**
 * Type (DESIGN-APP.md): the system font (SF Pro on iOS, Roboto on Android) in the platform's
 * text styles. React Native scales system-font text with Dynamic Type / the font-size setting
 * (allowFontScaling is on by default), so nothing here fixes a line height that would clip.
 * Numbers on the plate use SF Pro Rounded (`ui-rounded`) with tabular figures.
 */
export type Weight = 400 | 500 | 600 | 700 | 800;

const WEIGHT: Record<Weight, TextStyle['fontWeight']> = {
  400: '400',
  500: '500',
  600: '600',
  700: '700',
  800: '800',
};

/** A weight of the system font. */
export function font(weight: Weight = 400): Pick<TextStyle, 'fontWeight'> {
  return { fontWeight: WEIGHT[weight] };
}

/** Numbers always line up (tabular figures). */
export const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

/** SF Pro Rounded for the big numbers on the plate (iOS); the system font elsewhere. */
export const ROUNDED: TextStyle = Platform.OS === 'ios' ? { fontFamily: 'ui-rounded' } : {};

export type TextVariant =
  | 'display'
  | 'largeTitle'
  | 'title'
  | 'title3'
  | 'heading'
  | 'body'
  | 'bodyStrong'
  | 'small'
  | 'smallStrong'
  | 'footnote'
  | 'caption';

/**
 * The iOS text styles at the default (Large) size: largeTitle 34, title1 28, title3 20,
 * headline 17 semibold, body 17, subheadline 15, footnote 13, caption1 12.
 */
export const TEXT: Record<TextVariant, TextStyle> = {
  display: { fontSize: 44, fontWeight: '700', letterSpacing: -0.6, ...TABULAR, ...ROUNDED },
  largeTitle: { fontSize: 34, fontWeight: '700', letterSpacing: 0.4 },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: 0.3 },
  title3: { fontSize: 20, fontWeight: '600' },
  heading: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 17 },
  bodyStrong: { fontSize: 17, fontWeight: '600' },
  small: { fontSize: 15 },
  smallStrong: { fontSize: 15, fontWeight: '600' },
  footnote: { fontSize: 13 },
  caption: { fontSize: 12 },
};
