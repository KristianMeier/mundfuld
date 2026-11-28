import type { IconName as SharedIconName } from '@mundfuld/shared';
import { type SFSymbol, SymbolView } from 'expo-symbols';
import { useMemo } from 'react';
import type { ColorValue } from 'react-native';
import { SvgXml } from 'react-native-svg';

/**
 * The app's icons (DESIGN-APP.md "Icons"): SF Symbols through expo-symbols (the app is
 * iOS-only; the web preview draws none). Names are the shared Lucide names (packages/shared) plus a
 * few the app needs on its own, so screens keep the vocabulary of the web app.
 */
const SYMBOLS = {
  mic: 'mic.fill',
  camera: 'camera',
  image: 'photo.on.rectangle',
  keyboard: 'keyboard',
  pencil: 'pencil',
  barcode: 'barcode.viewfinder',
  search: 'magnifyingglass',
  plus: 'plus',
  plusCircle: 'plus.circle.fill',
  minus: 'minus',
  chevronLeft: 'chevron.left',
  chevronRight: 'chevron.right',
  chevronDown: 'chevron.down',
  arrowLeft: 'arrow.left',
  diary: 'fork.knife',
  history: 'chart.bar',
  settings: 'gearshape',
  close: 'xmark',
  trash: 'trash',
  check: 'checkmark',
  star: 'star',
  starFill: 'star.fill',
  clock: 'clock',
  bookmark: 'bookmark',
  sun: 'sun.max',
  moon: 'moon',
  monitor: 'circle.lefthalf.filled',
  download: 'square.and.arrow.up',
  logOut: 'rectangle.portrait.and.arrow.right',
  shield: 'hand.raised',
  info: 'info.circle',
  alert: 'exclamationmark.triangle',
  question: 'exclamationmark.circle',
  copy: 'doc.on.doc',
  target: 'target',
  stop: 'stop.fill',
  refresh: 'arrow.clockwise',
  user: 'person',
  externalLink: 'arrow.up.right',
  utensils: 'fork.knife',
  sparkles: 'sparkles',
  flash: 'bolt',
  activity: 'figure.run',
  flask: 'testtube.2',
  upload: 'doc.badge.plus',
  calendar: 'calendar',
  more: 'ellipsis.circle',
  move: 'arrow.right.arrow.left',
  micCircle: 'mic.circle',
  books: 'books.vertical',
  // Beta whatsMissing / dietGuidelines / household / recipes
  users: 'person.2',
  wifiOff: 'wifi.slash',
  share: 'square.and.arrow.up',
  leaf: 'leaf',
  link: 'link',
  checkCircle: 'checkmark.circle.fill',
  circle: 'circle',
  recipe: 'list.bullet.clipboard',
} as const satisfies Record<SharedIconName, SFSymbol> & Record<string, SFSymbol>;

export type IconName = keyof typeof SYMBOLS;

/** The SF Symbol name (native toolbar and menu items take it directly). */
export function sf(name: IconName): SFSymbol {
  return SYMBOLS[name];
}

/**
 * One icon. Always decorative – the button or row around it carries the label. `filled`
 * picks the filled variant where there is one (a chosen favourite star).
 */
export function Icon({
  name,
  size = 20,
  color,
  filled,
  weight,
}: {
  name: IconName;
  size?: number;
  color: ColorValue;
  /** Ignored: kept so older call sites compile; symbols have their own weight. */
  strokeWidth?: number;
  filled?: boolean;
  weight?: 'regular' | 'medium' | 'semibold' | 'bold';
}) {
  const symbol = SYMBOLS[filled && name === 'star' ? 'starFill' : name];
  return (
    <SymbolView
      name={symbol}
      size={size}
      tintColor={color}
      {...(weight ? { weight } : {})}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

/** The Mundfuld mark (docs/brand/mark.svg): a speech bubble with a bite out of it. */
const MARK =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><mask id="bite"><rect width="100" height="100" fill="#fff"/><circle cx="83.3" cy="34.2" r="10.8" fill="#000"/><circle cx="87.5" cy="47.5" r="11.7" fill="#000"/></mask></defs><g fill="COLOR" mask="url(#bite)"><circle cx="48.3" cy="47.5" r="40.8"/><path d="M62 80.5 L89.2 92.5 L81.8 70.5 Z" stroke="COLOR" stroke-width="2" stroke-linejoin="round"/></g></svg>';

export function Mark({ size, color }: { size: number; color: string }) {
  const xml = useMemo(() => MARK.split('COLOR').join(color), [color]);
  return <SvgXml xml={xml} width={size} height={size} />;
}
