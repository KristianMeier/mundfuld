import SegmentedControlClass, {
  type SegmentedControlProps,
} from '@react-native-segmented-control/segmented-control';
import { Stack } from 'expo-router';
import {
  Children,
  type ComponentType,
  Fragment,
  type ReactElement,
  type ReactNode,
  isValidElement,
  useEffect,
  useId,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  type ColorValue,
  Image,
  InputAccessoryView,
  Keyboard,
  Platform,
  Pressable,
  type PressableStateCallbackType,
  RefreshControl,
  ScrollView,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import { type Edge, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { da } from '@/i18n/da';
import { haptic } from '@/lib/haptics';
import { GUTTER, MAX_WIDTH, MIN_TOUCH, type Palette, RADIUS, SPACE } from '@/theme/tokens';
import { TEXT, type TextVariant, font } from '@/theme/type';
import { useTheme } from '@/theme/use-theme';
import { Icon, type IconName, Mark } from './icon';

/**
 * The building blocks of DESIGN-APP.md: system font, semantic colours, inset-grouped lists,
 * capsule buttons and the native segmented control. Screens are made from these so the whole
 * app follows the platform; only the plate (plate.tsx) carries its own look.
 */

// The library types the control as a class without React 19's JSX props.
const SegmentedControl = SegmentedControlClass as unknown as ComponentType<SegmentedControlProps>;

// --- text -----------------------------------------------------------------------------------

export type Tone =
  'ink' | 'muted' | 'faint' | 'accent' | 'danger' | 'accentInk' | 'plateInk' | 'plateMuted';

function toneColor(colors: Palette, tone: Tone): ColorValue {
  switch (tone) {
    case 'muted':
      return colors.inkMuted;
    case 'faint':
      return colors.inkFaint;
    case 'accent':
      return colors.accent;
    case 'danger':
      return colors.danger;
    case 'accentInk':
      return colors.accentInk;
    case 'plateInk':
      return colors.plateInk;
    case 'plateMuted':
      return colors.plateMuted;
    default:
      return colors.ink;
  }
}

/** Text in a system text style and a colour role. Scales with Dynamic Type. */
export function T({
  variant = 'body',
  tone = 'ink',
  style,
  ...props
}: TextProps & { variant?: TextVariant; tone?: Tone; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  return <Text {...props} style={[TEXT[variant], { color: toneColor(colors, tone) }, style]} />;
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return <T tone={muted ? 'muted' : 'ink'}>{children}</T>;
}

// --- page -----------------------------------------------------------------------------------

/**
 * A page under a native navigation bar: the scroll view is the screen's first child so the
 * large title collapses into the bar on scroll, and the system adds the bar/tab-bar insets
 * (`contentInsetAdjustmentBehavior="automatic"`). `bare` is for screens without a bar
 * (login, sign-up, consent): they get the safe area instead.
 */
export function Screen({
  children,
  bare,
  refreshing,
  onRefresh,
  gap = SPACE.xxl,
  footer,
  testID,
}: {
  children: ReactNode;
  /** A bar under the scrolling content (e.g. "Gem i dagbogen"). */
  footer?: ReactNode;
  bare?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  gap?: number;
  testID?: string;
}) {
  const { colors } = useTheme();
  const scroll = (
    <ScrollView
      testID={testID}
      style={[styles.flex, { backgroundColor: colors.surface }]}
      contentContainerStyle={[styles.page, { gap }]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      automaticallyAdjustKeyboardInsets
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={!!refreshing}
            onRefresh={onRefresh}
            tintColor={colors.accent}
            colors={[colors.accent]}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
  if (bare) {
    const edges: Edge[] = footer ? ['top'] : ['top', 'bottom'];
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: colors.surface }]} edges={edges}>
        {scroll}
        {footer ? <ActionBar>{footer}</ActionBar> : null}
      </SafeAreaView>
    );
  }
  if (!footer) return scroll;
  return (
    <View style={[styles.flex, { backgroundColor: colors.surface }]}>
      {scroll}
      <ActionBar>{footer}</ActionBar>
    </View>
  );
}

/** The bar at the bottom of a sheet: grouped background, hairline on top, safe-area padding. */
function ActionBar({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.actionBar,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
          paddingBottom: Math.max(insets.bottom, SPACE.m),
        },
      ]}
    >
      <View style={styles.actionBarInner}>{children}</View>
    </View>
  );
}

/**
 * The screen title in the native navigation bar (large on tab roots). There is no back link:
 * the system back button and the edge swipe go back. `subtitle` is shown under the bar.
 */
export function Header({
  title,
  large = false,
  subtitle,
}: {
  title: string;
  large?: boolean;
  subtitle?: ReactNode;
}) {
  return (
    <>
      <Stack.Title large={large}>{title}</Stack.Title>
      {subtitle ? (
        typeof subtitle === 'string' ? (
          <T variant="small" tone="muted" style={styles.inset}>
            {subtitle}
          </T>
        ) : (
          subtitle
        )
      ) : null}
    </>
  );
}

/** A section header above a group (meal name left, kcal right). */
export function SectionHeading({
  title,
  right,
  testID,
}: {
  title: string;
  right?: ReactNode;
  testID?: string;
}) {
  return (
    <View style={styles.sectionHeading} testID={testID}>
      <T variant="heading" accessibilityRole="header" style={styles.flex}>
        {title}
      </T>
      {typeof right === 'string' ? (
        <T variant="small" tone="muted" style={styles.tabular}>
          {right}
        </T>
      ) : (
        right
      )}
    </View>
  );
}

export function Logo({ width = 152 }: { width?: number }) {
  const { scheme } = useTheme();
  return (
    <Image
      source={
        scheme === 'dark'
          ? require('../../assets/logo-dark.png')
          : require('../../assets/logo-light.png')
      }
      style={{ width, height: width * (40 / 180) }}
      resizeMode="contain"
      accessibilityRole="image"
      accessibilityLabel="Mundfuld"
    />
  );
}

/** The app icon in miniature: the off-white mark on a brand-green rounded square. */
export function BrandMark({ size = 64 }: { size?: number }) {
  return (
    <View
      style={[
        styles.center,
        { width: size, height: size, borderRadius: size * 0.225, backgroundColor: '#1e6b5d' },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Mark size={size * 0.62} color="#f2f8f5" />
    </View>
  );
}

// --- surfaces -------------------------------------------------------------------------------

/** A rounded group on the grouped background (no border, no shadow – like a list section). */
export function Card({
  children,
  padded = true,
  gap = SPACE.m,
  style,
  testID,
}: {
  children: ReactNode;
  padded?: boolean;
  gap?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        padded ? { padding: SPACE.l, gap } : styles.unpadded,
        { backgroundColor: colors.surfaceRaised },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/**
 * A coloured rounded square with a white symbol (iOS Settings rows), or a soft circle for
 * empty states (`soft`).
 */
export function IconWell({
  icon,
  size = 30,
  tone = 'accent',
  soft,
}: {
  icon: IconName;
  size?: number;
  tone?: 'accent' | 'danger' | 'muted';
  soft?: boolean;
}) {
  const { colors } = useTheme();
  const solid =
    tone === 'danger' ? colors.danger : tone === 'muted' ? colors.inkMuted : colors.accent;
  const big = soft || size >= 44;
  return (
    <View
      style={[
        styles.center,
        {
          width: size,
          height: size,
          borderRadius: big ? size / 2 : size * 0.23,
          backgroundColor: big
            ? tone === 'danger'
              ? colors.dangerSoft
              : tone === 'muted'
                ? colors.surfaceSunken
                : colors.accentSoft
            : solid,
        },
      ]}
    >
      <Icon
        name={icon}
        size={Math.round(size * (big ? 0.5 : 0.6))}
        color={big ? solid : '#ffffff'}
      />
    </View>
  );
}

// --- buttons --------------------------------------------------------------------------------

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  /** 44 instead of 50 high. */
  compact?: boolean;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'link';
  /** Quiet buttons hug their label by default; the others fill the width. */
  align?: 'stretch' | 'start' | 'center';
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function pressedStyle({ pressed }: PressableStateCallbackType): ViewStyle | null {
  return pressed ? styles.pressed : null;
}

/**
 * Capsule buttons (iOS 26): primary = filled accent, secondary = tinted grey
 * fill with accent text, quiet = plain accent text (never underlined), danger = red text.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  compact,
  disabled,
  busy,
  accessibilityLabel,
  accessibilityRole = 'button',
  align,
  style,
  testID,
}: ButtonProps) {
  const { colors } = useTheme();
  const look: { bg: ColorValue; fg: ColorValue } = {
    primary: { bg: colors.accent, fg: colors.accentInk },
    secondary: { bg: colors.surfaceSunken, fg: colors.accent },
    quiet: { bg: 'transparent', fg: colors.accent },
    danger: { bg: colors.surfaceSunken, fg: colors.danger },
  }[variant];
  const off = !!(disabled || busy);
  const alignSelf = align ?? (variant === 'quiet' ? 'start' : 'stretch');
  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      testID={testID}
      hitSlop={variant === 'quiet' ? 4 : 0}
      style={(state) => [
        styles.button,
        {
          minHeight: compact || variant === 'quiet' ? MIN_TOUCH : 50,
          backgroundColor: look.bg,
          alignSelf: alignSelf === 'start' ? 'flex-start' : alignSelf,
          paddingHorizontal: variant === 'quiet' ? SPACE.xs : SPACE.xl,
        },
        off && styles.disabled,
        state.pressed && (variant === 'quiet' ? styles.pressedQuiet : styles.pressed),
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={look.fg} />
      ) : icon ? (
        <Icon name={icon} size={18} color={look.fg} />
      ) : null}
      <Text
        style={[
          TEXT.body,
          variant === 'quiet' ? null : font(600),
          { color: look.fg },
          styles.buttonText,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** A round icon-only button (prev/next, delete); the label is for VoiceOver/TalkBack. */
export function IconButton({
  icon,
  label,
  onPress,
  variant = 'plain',
  disabled,
  tone = 'accent',
  size = 44,
  filled,
  selected,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  variant?: 'plain' | 'raised' | 'soft';
  disabled?: boolean;
  tone?: 'ink' | 'accent' | 'danger' | 'muted' | 'plate';
  size?: number;
  filled?: boolean;
  selected?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const fg =
    tone === 'accent'
      ? colors.accent
      : tone === 'danger'
        ? colors.danger
        : tone === 'muted'
          ? colors.inkMuted
          : tone === 'plate'
            ? colors.plateMuted
            : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, ...(selected !== undefined ? { selected } : {}) }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      hitSlop={Math.max(0, (MIN_TOUCH - size) / 2)}
      style={(state) => [
        styles.center,
        { width: size, height: size, borderRadius: size / 2 },
        variant !== 'plain' && { backgroundColor: colors.surfaceSunken },
        disabled && styles.disabledStrong,
        state.pressed && styles.pressedQuiet,
      ]}
    >
      <Icon name={icon} size={Math.round(size * 0.45)} color={fg} filled={filled} />
    </Pressable>
  );
}

// --- inputs ---------------------------------------------------------------------------------

/**
 * "Færdig" above the number/decimal keyboard (iOS has no return key there). Give the
 * TextInput `inputAccessoryViewID={nativeID}`.
 */
export function KeyboardDoneBar({ nativeID }: { nativeID: string }) {
  const { colors } = useTheme();
  if (Platform.OS !== 'ios') return null;
  return (
    <InputAccessoryView nativeID={nativeID} backgroundColor={colors.surfaceSunken}>
      <View style={styles.doneBar}>
        <Button
          label={da.log.keyboardDone}
          accessibilityLabel={da.log.keyboardDoneLabel}
          variant="quiet"
          onPress={() => Keyboard.dismiss()}
        />
      </View>
    </InputAccessoryView>
  );
}

/**
 * Reads a changed message aloud with VoiceOver. `accessibilityLiveRegion` is Android-only, so
 * iOS needs an explicit announcement when a step, error or result appears.
 */
export function useAnnounce(text: string | null | undefined): void {
  useEffect(() => {
    if (text) AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
}

type FieldProps = TextInputProps & {
  label: string;
  hint?: string;
  error?: string | null;
  icon?: IconName;
  /** Hide the visible label (it stays the accessible name), e.g. a search field. */
  hideLabel?: boolean;
  /** A "Færdig" bar above the keyboard (number pads have no return key). */
  keyboardDone?: boolean;
};

/** A grouped text field: label above (footnote), filled rounded field, hint/error below. */
export function TextField({
  label,
  hint,
  error,
  icon,
  hideLabel,
  keyboardDone,
  style,
  multiline,
  ...input
}: FieldProps) {
  const { colors } = useTheme();
  const doneId = useId();
  useAnnounce(error);
  return (
    <View style={styles.field}>
      {hideLabel ? null : (
        <T variant="footnote" tone="muted" style={styles.inset}>
          {label}
        </T>
      )}
      <View style={styles.inputWrap}>
        {icon ? (
          <View style={styles.inputIcon} pointerEvents="none">
            <Icon name={icon} size={17} color={colors.inkMuted} />
          </View>
        ) : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.inkFaint}
          selectionColor={colors.accent}
          cursorColor={colors.accent}
          multiline={multiline}
          style={[
            styles.input,
            {
              color: colors.ink,
              backgroundColor: colors.surfaceRaised,
              borderColor: error ? colors.danger : 'transparent',
              paddingLeft: icon ? 40 : SPACE.l,
            },
            multiline && styles.multiline,
            style,
          ]}
          {...(keyboardDone ? { inputAccessoryViewID: doneId } : {})}
          {...input}
        />
        {keyboardDone ? <KeyboardDoneBar nativeID={doneId} /> : null}
      </View>
      {hint ? (
        <T variant="footnote" tone="muted" style={styles.inset}>
          {hint}
        </T>
      ) : null}
      {error ? (
        <T variant="footnote" tone="danger" style={styles.inset}>
          {error}
        </T>
      ) : null}
    </View>
  );
}

/** A tappable row with a checkmark circle (consent, 18+) – there is no checkbox on iOS. */
export function CheckRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={() => {
        haptic.selection();
        onChange(!checked);
      }}
      style={({ pressed }) => [
        styles.check,
        { backgroundColor: pressed ? colors.surfaceSunken : colors.surfaceRaised },
      ]}
    >
      <View
        style={[
          styles.box,
          { borderColor: checked ? colors.accent : colors.inkFaint },
          checked && { backgroundColor: colors.accent },
        ]}
      >
        {checked ? <Icon name="check" size={14} color={colors.accentInk} weight="bold" /> : null}
      </View>
      <T variant="small" style={styles.flex}>
        {label}
      </T>
    </Pressable>
  );
}

/** − [count] + for amounts, like UIStepper with the value in the middle. */
export function Stepper({
  value,
  onChangeText,
  onLess,
  onMore,
  lessLabel,
  moreLabel,
  inputLabel,
  invalid,
  testID,
}: {
  value: string;
  onChangeText: (t: string) => void;
  onLess: () => void;
  onMore: () => void;
  lessLabel: string;
  moreLabel: string;
  inputLabel: string;
  invalid?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const doneId = useId();
  return (
    <View style={[styles.stepper, { backgroundColor: colors.surfaceRaised }]}>
      <KeyboardDoneBar nativeID={doneId} />
      <IconButton
        icon="minus"
        label={lessLabel}
        onPress={() => {
          haptic.selection();
          onLess();
        }}
        variant="soft"
        size={40}
      />
      <TextInput
        accessibilityLabel={inputLabel}
        value={value}
        onChangeText={onChangeText}
        keyboardType="decimal-pad"
        inputMode="decimal"
        selectTextOnFocus
        inputAccessoryViewID={doneId}
        selectionColor={colors.accent}
        testID={testID}
        style={[styles.stepperInput, font(600), { color: invalid ? colors.danger : colors.ink }]}
      />
      <IconButton
        icon="plus"
        label={moreLabel}
        onPress={() => {
          haptic.selection();
          onMore();
        }}
        variant="soft"
        size={40}
      />
    </View>
  );
}

// --- choices --------------------------------------------------------------------------------

export type Option<V extends string> = {
  value: V;
  label: string;
  icon?: IconName;
  /** Two icons side by side (e.g. "Foto + tale"); only drawn by the web fallback. */
  icons?: readonly IconName[];
  a11y?: string;
};

/**
 * The native segmented control (UISegmentedControl; the library draws its own in the web
 * preview). Selection change = a selection haptic.
 * `role` is passed on for tests and screen readers (tab = screen switch, radio = setting).
 */
export function Segmented<V extends string>({
  options,
  value,
  onChange,
  label,
  role = 'radio',
  disabled,
}: {
  options: readonly Option<V>[];
  value: V;
  onChange: (v: V) => void;
  label: string;
  role?: 'radio' | 'tab';
  /** Ignored: the native control has text segments only. */
  stacked?: boolean;
  disabled?: boolean;
}) {
  const { colors, scheme } = useTheme();
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  return (
    <SegmentedControl
      accessibilityLabel={label}
      accessibilityRole={role === 'tab' ? 'tablist' : 'radiogroup'}
      values={options.map((o) => o.label)}
      selectedIndex={index}
      enabled={!disabled}
      appearance={scheme}
      style={styles.segmented}
      onChange={(e) => {
        const next = options[e.nativeEvent.selectedSegmentIndex];
        if (!next || next.value === value) return;
        haptic.selection();
        onChange(next.value);
      }}
    />
  );
}

/** Capsules that wrap (meals, units). Selected = accent fill with a checkmark. */
export function ChipGroup<V extends string>({
  options,
  value,
  onChange,
  label,
  showLabel = true,
}: {
  options: readonly Option<V>[];
  value: V;
  onChange: (v: V) => void;
  label: string;
  showLabel?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      {showLabel ? (
        <T variant="footnote" tone="muted" style={styles.inset}>
          {label}
        </T>
      ) : null}
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityLabel={o.a11y ?? o.label}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => {
                if (!selected) haptic.selection();
                onChange(o.value);
              }}
              style={(state) => [
                styles.chip,
                { backgroundColor: selected ? colors.accent : colors.surfaceRaised },
                pressedStyle(state),
              ]}
            >
              {selected ? (
                <Icon name="check" size={13} color={colors.accentInk} weight="bold" />
              ) : null}
              <Text
                style={[
                  TEXT.small,
                  selected && font(600),
                  { color: selected ? colors.accentInk : colors.ink },
                ]}
              >
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// --- inset-grouped lists --------------------------------------------------------------------

/**
 * An inset-grouped list section (iOS Settings/Health): header above, rows separated by
 * hairlines inset to the text, footer below.
 */
export function ListGroup({
  title,
  footer,
  children,
  testID,
  right,
}: {
  title?: string;
  footer?: ReactNode;
  children: ReactNode;
  testID?: string;
  /** Something next to the header (kcal total, a menu button). */
  right?: ReactNode;
}) {
  const { colors } = useTheme();
  const rows = Children.toArray(children).filter(isValidElement) as ReactElement<{
    icon?: unknown;
  }>[];
  return (
    <View style={styles.group} testID={testID}>
      {title ? (
        <View style={styles.groupHead}>
          <T variant="footnote" tone="muted" accessibilityRole="header" style={styles.flex}>
            {title}
          </T>
          {typeof right === 'string' ? (
            <T variant="footnote" tone="muted" style={styles.tabular}>
              {right}
            </T>
          ) : (
            right
          )}
        </View>
      ) : null}
      <Card padded={false}>
        {rows.map((row, i) => (
          <Fragment key={row.key ?? i}>
            {i > 0 ? (
              <View
                style={[
                  styles.separator,
                  {
                    backgroundColor: colors.line,
                    marginLeft: row.props.icon ? SPACE.l + 30 + SPACE.m : SPACE.l,
                  },
                ]}
              />
            ) : null}
            {row}
          </Fragment>
        ))}
      </Card>
      {footer ? (
        typeof footer === 'string' ? (
          <T variant="footnote" tone="muted" style={styles.groupFooter}>
            {footer}
          </T>
        ) : (
          <View style={styles.groupFooter}>{footer}</View>
        )
      ) : null}
    </View>
  );
}

/** One list row: icon well, label (+ secondary text), value, chevron or a control. */
export function ListRow({
  icon,
  label,
  sublabel,
  value,
  onPress,
  onLongPress,
  external,
  destructive,
  tinted,
  right,
  accessibilityLabel,
  accessibilityRole,
  disabled,
  chevron,
  stacked,
  testID,
}: {
  icon?: IconName;
  label: string;
  sublabel?: string;
  value?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  external?: boolean;
  destructive?: boolean;
  /** Accent label without an icon (an "Add" row). */
  tinted?: boolean;
  right?: ReactNode;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'link';
  disabled?: boolean;
  /** Show the disclosure chevron (default: when pressable and nothing on the right). */
  chevron?: boolean;
  /** Label above the value/control instead of beside it (large Dynamic Type, useLargeText). */
  stacked?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const rowStyle = stacked ? [styles.row, styles.rowStacked] : styles.row;
  const showChevron = chevron ?? (!!onPress && !right && !destructive && !tinted);
  const content = (
    <>
      {icon ? <IconWell icon={icon} tone={destructive ? 'danger' : 'accent'} /> : null}
      <View style={stacked ? null : styles.flex}>
        <T variant="body" tone={destructive ? 'danger' : tinted ? 'accent' : 'ink'}>
          {label}
        </T>
        {sublabel ? (
          <T variant="footnote" tone="muted">
            {sublabel}
          </T>
        ) : null}
      </View>
      {value ? (
        <T variant="body" tone="muted" style={styles.tabular}>
          {value}
        </T>
      ) : null}
      {right}
      {showChevron || (external && onPress) ? (
        <Icon
          name={external ? 'externalLink' : 'chevronRight'}
          size={14}
          color={colors.inkFaint}
          weight="semibold"
        />
      ) : null}
    </>
  );
  if (!onPress) {
    return (
      <View style={rowStyle} testID={testID}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole={accessibilityRole ?? 'button'}
      accessibilityLabel={accessibilityLabel ?? rowLabel(label, sublabel, value)}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      testID={testID}
      style={({ pressed }) => [
        rowStyle,
        pressed && { backgroundColor: colors.surfaceSunken },
        disabled && styles.disabled,
      ]}
    >
      {content}
    </Pressable>
  );
}

// --- feedback -------------------------------------------------------------------------------

/**
 * A message in the content. `danger` for errors (read aloud), `success` for "Gemt", `info`
 * for hints. Optional title and actions (quiet buttons).
 */
export function Alert({
  children,
  title,
  tone = 'danger',
  actions,
  testID,
}: {
  children: ReactNode;
  title?: string;
  tone?: 'danger' | 'success' | 'info';
  actions?: ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  const isDanger = tone === 'danger';
  const icon: IconName = isDanger ? 'alert' : tone === 'success' ? 'check' : 'info';
  const fg = isDanger ? colors.danger : colors.accent;
  // Errors and confirmations are read aloud when they appear (hints are not).
  useAnnounce(
    tone === 'info'
      ? null
      : [title, typeof children === 'string' ? children : null].filter(Boolean).join('. '),
  );
  return (
    <View
      accessibilityRole={isDanger ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
      testID={testID}
      style={[styles.alert, { backgroundColor: colors.surfaceRaised }]}
    >
      <View style={styles.alertIcon}>
        <Icon name={icon} size={18} color={fg} />
      </View>
      <View style={[styles.flex, styles.alertBody]}>
        {title ? <T variant="bodyStrong">{title}</T> : null}
        {typeof children === 'string' ? <T variant="small">{children}</T> : children}
        {actions ? <View style={styles.alertActions}>{actions}</View> : null}
      </View>
    </View>
  );
}

/** An empty state (ContentUnavailableView): a symbol in a soft circle, one sentence, one action. */
export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: IconName;
  title?: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <IconWell icon={icon} size={64} soft />
      {title ? (
        <T variant="title3" style={styles.textCenter}>
          {title}
        </T>
      ) : null}
      <T variant="small" tone="muted" style={styles.textCenter}>
        {text}
      </T>
      {action}
    </View>
  );
}

/** VoiceOver name of a row: what it shows, in reading order ("Mål, 2.000 kcal"). */
export function rowLabel(label: string, sublabel?: string, value?: string): string {
  return [label, sublabel, value].filter(Boolean).join(', ');
}

/** A spinner VoiceOver reads as "<label>, in progress". */
export function Loading({ label }: { label: string }) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      style={styles.loading}
    >
      <ActivityIndicator />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  tabular: { fontVariant: ['tabular-nums'] },
  inset: { paddingHorizontal: SPACE.l },
  page: {
    paddingHorizontal: GUTTER,
    paddingTop: SPACE.s,
    paddingBottom: SPACE.xxxl,
    maxWidth: MAX_WIDTH,
    width: '100%',
    alignSelf: 'center',
  },
  actionBar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: SPACE.m },
  actionBarInner: {
    paddingHorizontal: GUTTER,
    gap: SPACE.m,
    maxWidth: MAX_WIDTH,
    width: '100%',
    alignSelf: 'center',
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: SPACE.m,
    paddingHorizontal: SPACE.l,
  },
  card: { borderRadius: RADIUS.card },
  unpadded: { overflow: 'hidden' },
  button: {
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: SPACE.s,
  },
  buttonText: { textAlign: 'center', flexShrink: 1 },
  disabled: { opacity: 0.45 },
  disabledStrong: { opacity: 0.3 },
  pressed: { opacity: 0.8 },
  pressedQuiet: { opacity: 0.4 },
  field: { gap: 6 },
  inputWrap: { justifyContent: 'center' },
  inputIcon: { position: 'absolute', left: 14, zIndex: 1 },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: RADIUS.control,
    paddingRight: SPACE.l,
    paddingVertical: 11,
    fontSize: 17,
  },
  multiline: { minHeight: 132, textAlignVertical: 'top', paddingTop: 12 },
  check: {
    minHeight: MIN_TOUCH,
    borderRadius: RADIUS.control,
    paddingHorizontal: SPACE.l,
    paddingVertical: SPACE.m,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
  },
  box: {
    width: 22,
    height: 22,
    borderWidth: 1.5,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.control,
    padding: 4,
    gap: 4,
  },
  stepperInput: {
    flex: 1,
    minWidth: 0,
    width: '100%',
    fontSize: 22,
    textAlign: 'center',
    minHeight: 44,
    padding: 0,
  },
  segmented: { minHeight: 32 },
  doneBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: SPACE.l,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.s },
  chip: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  group: { gap: 6 },
  groupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.s,
    paddingHorizontal: SPACE.l,
    minHeight: 20,
  },
  groupFooter: { paddingHorizontal: SPACE.l },
  separator: { height: StyleSheet.hairlineWidth },
  row: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    paddingHorizontal: SPACE.l,
    paddingVertical: 11,
  },
  rowStacked: { flexDirection: 'column', alignItems: 'stretch', gap: SPACE.xs },
  alert: {
    flexDirection: 'row',
    gap: SPACE.m,
    borderRadius: RADIUS.card,
    padding: SPACE.m,
  },
  alertIcon: { paddingTop: 1 },
  alertBody: { gap: 4 },
  alertActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: SPACE.l },
  empty: {
    alignItems: 'center',
    gap: SPACE.m,
    paddingVertical: SPACE.xxl,
    paddingHorizontal: SPACE.l,
  },
  loading: { paddingVertical: 48 },
});
