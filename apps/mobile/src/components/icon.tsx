import type { IconName as SharedIconName } from '@mundfuld/shared';
import { type AndroidSymbol, type SFSymbol, SymbolView } from 'expo-symbols';
import { useMemo } from 'react';
import type { ColorValue } from 'react-native';
import { SvgXml } from 'react-native-svg';

type AndroidName = AndroidSymbol;
type Symbol = { ios: SFSymbol; android: AndroidName };

/**
 * The app's icons (DESIGN-APP.md "Icons"): SF Symbols on iOS, Material Symbols on Android and
 * web, both through expo-symbols. The names are the shared Lucide names (packages/shared) plus a
 * few the app needs on its own, so screens keep one vocabulary on every platform.
 */
const SYMBOLS = {
  mic: { ios: 'mic.fill', android: 'mic' },
  camera: { ios: 'camera', android: 'photo_camera' },
  image: { ios: 'photo.on.rectangle', android: 'image' },
  keyboard: { ios: 'keyboard', android: 'keyboard' },
  pencil: { ios: 'pencil', android: 'edit' },
  barcode: { ios: 'barcode.viewfinder', android: 'barcode_scanner' },
  search: { ios: 'magnifyingglass', android: 'search' },
  plus: { ios: 'plus', android: 'add' },
  plusCircle: { ios: 'plus.circle.fill', android: 'add_circle' },
  minus: { ios: 'minus', android: 'remove' },
  chevronLeft: { ios: 'chevron.left', android: 'chevron_left' },
  chevronRight: { ios: 'chevron.right', android: 'chevron_right' },
  chevronDown: { ios: 'chevron.down', android: 'expand_more' },
  arrowLeft: { ios: 'arrow.left', android: 'arrow_back' },
  diary: { ios: 'fork.knife', android: 'restaurant' },
  history: { ios: 'chart.bar', android: 'bar_chart' },
  settings: { ios: 'gearshape', android: 'settings' },
  close: { ios: 'xmark', android: 'close' },
  trash: { ios: 'trash', android: 'delete' },
  check: { ios: 'checkmark', android: 'check' },
  star: { ios: 'star', android: 'star' },
  starFill: { ios: 'star.fill', android: 'star' },
  clock: { ios: 'clock', android: 'schedule' },
  bookmark: { ios: 'bookmark', android: 'bookmark' },
  sun: { ios: 'sun.max', android: 'light_mode' },
  moon: { ios: 'moon', android: 'dark_mode' },
  monitor: { ios: 'circle.lefthalf.filled', android: 'brightness_auto' },
  download: { ios: 'square.and.arrow.up', android: 'download' },
  logOut: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout' },
  shield: { ios: 'hand.raised', android: 'shield' },
  info: { ios: 'info.circle', android: 'info' },
  alert: { ios: 'exclamationmark.triangle', android: 'warning' },
  question: { ios: 'exclamationmark.circle', android: 'error' },
  copy: { ios: 'doc.on.doc', android: 'content_copy' },
  target: { ios: 'target', android: 'track_changes' },
  stop: { ios: 'stop.fill', android: 'stop' },
  refresh: { ios: 'arrow.clockwise', android: 'refresh' },
  user: { ios: 'person', android: 'person' },
  externalLink: { ios: 'arrow.up.right', android: 'open_in_new' },
  utensils: { ios: 'fork.knife', android: 'restaurant' },
  sparkles: { ios: 'sparkles', android: 'auto_awesome' },
  flash: { ios: 'bolt', android: 'flash_on' },
  activity: { ios: 'figure.run', android: 'directions_run' },
  flask: { ios: 'testtube.2', android: 'science' },
  upload: { ios: 'doc.badge.plus', android: 'upload_file' },
  calendar: { ios: 'calendar', android: 'calendar_month' },
  more: { ios: 'ellipsis.circle', android: 'more_horiz' },
  move: { ios: 'arrow.right.arrow.left', android: 'drive_file_move' },
  micCircle: { ios: 'mic.circle', android: 'mic' },
  books: { ios: 'books.vertical', android: 'menu_book' },
} as const satisfies Record<SharedIconName, Symbol> & Record<string, Symbol>;

export type IconName = keyof typeof SYMBOLS;

/** The SF Symbol name (native toolbar and menu items take the iOS name). */
export function sf(name: IconName): SFSymbol {
  return SYMBOLS[name].ios;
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
      name={{ ios: symbol.ios, android: symbol.android, web: symbol.android }}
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
