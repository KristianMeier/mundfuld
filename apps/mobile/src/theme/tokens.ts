/**
 * Design tokens – the same values as apps/web/src/styles.css (one warm accent, calm neutrals,
 * light and dark). Change both places together.
 */
export type Palette = {
  accent: string;
  accentInk: string;
  surface: string;
  surfaceRaised: string;
  ink: string;
  inkMuted: string;
  line: string;
  danger: string;
};

export const light: Palette = {
  accent: '#24786a',
  accentInk: '#ffffff',
  surface: '#fbf8f4',
  surfaceRaised: '#ffffff',
  ink: '#1f1b16',
  inkMuted: '#5c544b',
  line: '#e7e0d6',
  danger: '#b42318',
};

export const dark: Palette = {
  accent: '#5cc4ae',
  accentInk: '#1f1b16',
  surface: '#171411',
  surfaceRaised: '#221e1a',
  ink: '#f4efe8',
  inkMuted: '#b5aca1',
  line: '#38322c',
  danger: '#f97066',
};

/** Touch targets are at least 44 pt (SPEC.md 13). */
export const MIN_TOUCH = 48;
export const RADIUS = 12;
