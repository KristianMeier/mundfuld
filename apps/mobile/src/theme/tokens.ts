import { type ColorValue, Platform, PlatformColor } from 'react-native';

/**
 * Colour tokens. The app follows DESIGN-APP.md: the brand lives in two places only – the accent
 * tint and the spruce "plate" (with the macro colours from DESIGN.md) – and everything else is a
 * semantic iOS system colour (`PlatformColor`), so light/dark mode, Increase Contrast and
 * Liquid Glass just work. The web preview (screenshots only) keeps the DESIGN.md hex values
 * (same as apps/web/src/styles.css).
 */
export type Palette = {
  /** Grouped page background (iOS systemGroupedBackground). */
  surface: ColorValue;
  /** Rows, cards and inputs on the grouped background. */
  surfaceRaised: ColorValue;
  /** Fills: progress tracks, pressed rows, the segmented-control track. */
  surfaceSunken: ColorValue;
  ink: ColorValue;
  inkMuted: ColorValue;
  /** Faint text (placeholders, disabled). */
  inkFaint: ColorValue;
  line: ColorValue;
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
  danger: ColorValue;
  dangerSoft: string;
  /** Low-confidence marks in the review ("Er det rigtigt?"). */
  warning: ColorValue;
};

type Brand = Omit<Palette, 'surface' | 'surfaceRaised' | 'surfaceSunken' | 'ink' | 'inkMuted' | 'inkFaint' | 'line' | 'danger' | 'warning'>;

const brandLight: Brand = {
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
  dangerSoft: '#fbeae8',
};

const brandDark: Brand = {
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
  dangerSoft: '#3a1f1d',
};

/** iOS semantic colours; they follow the appearance set with Appearance.setColorScheme. */
function iosSystem(): Pick<Palette, Exclude<keyof Palette, keyof Brand>> {
  return {
    surface: PlatformColor('systemGroupedBackground'),
    surfaceRaised: PlatformColor('secondarySystemGroupedBackground'),
    surfaceSunken: PlatformColor('tertiarySystemFill'),
    ink: PlatformColor('label'),
    inkMuted: PlatformColor('secondaryLabel'),
    inkFaint: PlatformColor('tertiaryLabel'),
    line: PlatformColor('separator'),
    danger: PlatformColor('systemRed'),
    warning: PlatformColor('systemOrange'),
  };
}

/** The web preview (screenshots only) has no PlatformColor. */
const IOS = Platform.OS !== 'web';

export const light: Palette = {
  ...brandLight,
  ...(IOS
    ? iosSystem()
    : {
        surface: '#f3f5f3',
        surfaceRaised: '#ffffff',
        surfaceSunken: '#e9eeeb',
        ink: '#16201c',
        inkMuted: '#5b6762',
        inkFaint: '#8a9590',
        line: '#dde4e0',
        danger: '#b42318',
        warning: '#b25e09',
      }),
};

export const dark: Palette = {
  ...brandDark,
  ...(IOS
    ? iosSystem()
    : {
        surface: '#0e1412',
        surfaceRaised: '#171f1c',
        surfaceSunken: '#1f2925',
        ink: '#edf3f0',
        inkMuted: '#a1afa9',
        inkFaint: '#6f7c77',
        line: '#28332f',
        danger: '#f97066',
        warning: '#f5a524',
      }),
};

/** On the plate the macro colours always use the dark-mode tints (they read on spruce). */
export const PLATE_MACROS = {
  protein: brandDark.protein,
  carbs: brandDark.carbs,
  fat: brandDark.fat,
} as const;

/** Touch targets are at least 44 (Apple HIG). */
export const MIN_TOUCH = 44;

/** Only the plate keeps its own radius; rows and sheets use the system's. */
export const RADIUS = { plate: 28, card: 22, control: 12, pill: 999 } as const;

/** Spacing scale 4/8/12/16/20/24/32. The page gutter is the system list inset (16/20). */
export const SPACE = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32 } as const;
export const GUTTER = 16;
/** Readable content width on big phones and tablets. */
export const MAX_WIDTH = 640;
