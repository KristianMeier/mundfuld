/**
 * Design tokens – DESIGN.md, the same values as apps/web/src/styles.css (calm Nordic surfaces,
 * one spruce "plate", colour only where it carries meaning). Change both places together.
 */
export type Palette = {
  surface: string;
  surfaceRaised: string;
  surfaceSunken: string;
  ink: string;
  inkMuted: string;
  line: string;
  accent: string;
  accentInk: string;
  accentSoft: string;
  plate: string;
  plateInk: string;
  plateMuted: string;
  plateRing: string;
  /** The ring's track: plate-ink at 14 %. */
  plateTrack: string;
  protein: string;
  carbs: string;
  fat: string;
  danger: string;
  dangerSoft: string;
  /** Floating bars only (tab bar); none in dark mode. */
  shadow: string | null;
};

export const light: Palette = {
  surface: '#f3f5f3',
  surfaceRaised: '#ffffff',
  surfaceSunken: '#e9eeeb',
  ink: '#16201c',
  inkMuted: '#5b6762',
  line: '#dde4e0',
  accent: '#1f7363',
  accentInk: '#ffffff',
  accentSoft: '#e2f0eb',
  plate: '#163f36',
  plateInk: '#f2f8f5',
  plateMuted: '#a8c6bc',
  plateRing: '#7fd8c0',
  plateTrack: 'rgba(242, 248, 245, 0.14)',
  protein: '#3b6db3',
  carbs: '#c4861c',
  fat: '#8a5bb6',
  danger: '#b42318',
  dangerSoft: '#fbeae8',
  shadow: 'rgb(22, 32, 28)',
};

export const dark: Palette = {
  surface: '#0e1412',
  surfaceRaised: '#171f1c',
  surfaceSunken: '#1f2925',
  ink: '#edf3f0',
  inkMuted: '#a1afa9',
  line: '#28332f',
  accent: '#5cc4ae',
  accentInk: '#0e1412',
  accentSoft: '#1b3530',
  plate: '#173a32',
  plateInk: '#f2f8f5',
  plateMuted: '#a8c6bc',
  plateRing: '#7fd8c0',
  plateTrack: 'rgba(242, 248, 245, 0.14)',
  protein: '#86aae8',
  carbs: '#e3b357',
  fat: '#bb99e3',
  danger: '#f97066',
  dangerSoft: '#3a1f1d',
  shadow: null,
};

/** On the plate the macro colours always use the dark-mode tints (they read on spruce). */
export const PLATE_MACROS = { protein: dark.protein, carbs: dark.carbs, fat: dark.fat } as const;

/** Touch targets are at least 48 (SPEC.md 13, DESIGN.md). */
export const MIN_TOUCH = 48;

/** Radius by hierarchy: plate 28 · card 20 · control 14 · chip/pill 999. */
export const RADIUS = { plate: 28, card: 20, control: 14, pill: 999 } as const;

/** Spacing scale 4/8/12/16/20/24/32; page gutter 20. */
export const SPACE = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32 } as const;
export const GUTTER = 20;
/** Single column on phones and tablets. */
export const MAX_WIDTH = 560;
