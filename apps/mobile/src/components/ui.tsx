import {
  Children,
  Fragment,
  type ReactElement,
  type ReactNode,
  isValidElement,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Image,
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
import { GUTTER, MAX_WIDTH, MIN_TOUCH, type Palette, RADIUS, SPACE } from '@/theme/tokens';
import { TEXT, type TextVariant, font } from '@/theme/type';
import { useTheme } from '@/theme/use-theme';
import { Icon, type IconName, Mark } from './icon';

/** The building blocks of DESIGN.md "Components" – every screen is made from these. */

// --- text -----------------------------------------------------------------------------------

export type Tone = 'ink' | 'muted' | 'accent' | 'danger' | 'accentInk' | 'plateInk' | 'plateMuted';

function toneColor(colors: Palette, tone: Tone): string {
  switch (tone) {
    case 'muted':
      return colors.inkMuted;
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

/** Text in the type scale (Figtree by weight) and a colour role. */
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
 * A page: safe area + scroll (the focused field scrolls above the keyboard on iOS; Android
 * resizes itself). Tab screens pass `inTabs` – the tab bar handles the bottom inset.
 */
export function Screen({
  children,
  inTabs,
  refreshing,
  onRefresh,
  gap = SPACE.xxl,
  footer,
}: {
  children: ReactNode;
  /** A sticky action bar under the scrolling content (e.g. "Gem i dagbogen"). */
  footer?: ReactNode;
  inTabs?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  gap?: number;
}) {
  const { colors } = useTheme();
  const edges: Edge[] = inTabs || footer ? ['top'] : ['top', 'bottom'];
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.surface }]} edges={edges}>
      <ScrollView
        contentContainerStyle={[styles.page, { gap }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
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
      {footer ? <ActionBar>{footer}</ActionBar> : null}
    </SafeAreaView>
  );
}

/** The sticky bar at the bottom of a screen: raised, hairline on top, soft shadow in light mode. */
function ActionBar({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.actionBar,
        {
          backgroundColor: colors.surfaceRaised,
          borderTopColor: colors.line,
          paddingBottom: Math.max(insets.bottom, SPACE.m),
        },
        colors.shadow
          ? {
              shadowColor: colors.shadow,
              shadowOpacity: 0.08,
              shadowRadius: 24,
              shadowOffset: { width: 0, height: -8 },
              elevation: 8,
            }
          : null,
      ]}
    >
      <View style={styles.actionBarInner}>{children}</View>
    </View>
  );
}

/**
 * Screen header: a large left-aligned title; sub-pages get a round back button (chevron)
 * left of the title instead of a "← Tilbage" link.
 */
export function Header({
  title,
  subtitle,
  onBack,
  backLabel = 'Tilbage',
  right,
  titleTestID,
}: {
  title: string;
  subtitle?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  right?: ReactNode;
  titleTestID?: string;
}) {
  return (
    <View style={styles.header}>
      {onBack ? (
        <IconButton icon="chevronLeft" label={backLabel} onPress={onBack} variant="raised" />
      ) : null}
      <View style={styles.flex}>
        <T variant="title" accessibilityRole="header" testID={titleTestID}>
          {title}
        </T>
        {subtitle ? (
          typeof subtitle === 'string' ? (
            <T variant="small" tone="muted">
              {subtitle}
            </T>
          ) : (
            subtitle
          )
        ) : null}
      </View>
      {right}
    </View>
  );
}

/** A heading above a card (meal name left, kcal right). */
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
      accessibilityLabel="Mundfuld.app"
    />
  );
}

/** The app icon in miniature: the off-white mark on a brand-green rounded square. */
export function BrandMark({ size = 64 }: { size?: number }) {
  return (
    <View
      style={[
        styles.brandMark,
        { width: size, height: size, borderRadius: size * 0.28, backgroundColor: '#1e6b5d' },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Mark size={size * 0.62} color="#f2f8f5" />
    </View>
  );
}

// --- surfaces -------------------------------------------------------------------------------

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
        { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** A coloured square with an icon (list rows, empty states, hero cards). */
export function IconWell({
  icon,
  size = 36,
  tone = 'accent',
}: {
  icon: IconName;
  size?: number;
  tone?: 'accent' | 'danger' | 'muted';
}) {
  const { colors } = useTheme();
  const bg =
    tone === 'danger'
      ? colors.dangerSoft
      : tone === 'muted'
        ? colors.surfaceSunken
        : colors.accentSoft;
  const fg = tone === 'danger' ? colors.danger : tone === 'muted' ? colors.inkMuted : colors.accent;
  return (
    <View
      style={[
        styles.well,
        { width: size, height: size, borderRadius: size * 0.3, backgroundColor: bg },
      ]}
    >
      <Icon name={icon} size={Math.round(size * 0.55)} color={fg} />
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
  /** 48 instead of 52 high. */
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
  const look = {
    primary: { bg: colors.accent, fg: colors.accentInk, border: colors.accent },
    secondary: { bg: colors.surfaceRaised, fg: colors.ink, border: colors.line },
    quiet: { bg: 'transparent', fg: colors.accent, border: 'transparent' },
    danger: { bg: colors.surfaceRaised, fg: colors.danger, border: colors.line },
  }[variant];
  const off = !!(disabled || busy);
  const alignSelf = (align ?? (variant === 'quiet' ? 'start' : 'stretch')) as
    'stretch' | 'start' | 'center';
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
          minHeight: compact || variant === 'quiet' ? MIN_TOUCH : 52,
          backgroundColor: look.bg,
          borderColor: look.border,
          alignSelf: alignSelf === 'start' ? 'flex-start' : alignSelf,
          paddingHorizontal: variant === 'quiet' ? SPACE.xs : SPACE.xl,
        },
        off && styles.disabled,
        pressedStyle(state),
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={look.fg} />
      ) : icon ? (
        <Icon name={icon} size={20} color={look.fg} />
      ) : null}
      <Text style={[TEXT.bodyStrong, { color: look.fg }, styles.buttonText]} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A round icon-only button (back, prev/next, delete); the label is for screen readers. */
export function IconButton({
  icon,
  label,
  onPress,
  variant = 'plain',
  disabled,
  tone = 'ink',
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
        styles.iconButton,
        { width: size, height: size, borderRadius: size / 2 },
        variant === 'raised' && {
          backgroundColor: colors.surfaceRaised,
          borderColor: colors.line,
          borderWidth: 1,
        },
        variant === 'soft' && { backgroundColor: colors.surfaceSunken },
        disabled && styles.disabledStrong,
        pressedStyle(state),
      ]}
    >
      <Icon name={icon} size={20} color={fg} filled={filled} />
    </Pressable>
  );
}

// --- inputs ---------------------------------------------------------------------------------

type FieldProps = TextInputProps & {
  label: string;
  hint?: string;
  error?: string | null;
  icon?: IconName;
  /** Hide the visible label (it stays the accessible name), e.g. a search field. */
  hideLabel?: boolean;
};

export function TextField({
  label,
  hint,
  error,
  icon,
  hideLabel,
  style,
  multiline,
  onFocus,
  onBlur,
  ...input
}: FieldProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      {hideLabel ? null : <T variant="smallStrong">{label}</T>}
      <View style={styles.inputWrap}>
        {icon ? (
          <View style={styles.inputIcon} pointerEvents="none">
            <Icon name={icon} size={20} color={colors.inkMuted} />
          </View>
        ) : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.inkMuted}
          multiline={multiline}
          style={[
            styles.input,
            // No lineHeight on a single-line input: iOS then draws the text off-centre.
            font(400),
            {
              color: colors.ink,
              backgroundColor: colors.surfaceRaised,
              borderColor: error ? colors.danger : focused ? colors.accent : colors.line,
              paddingLeft: icon ? 44 : SPACE.l,
            },
            multiline && styles.multiline,
            style,
          ]}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...input}
        />
      </View>
      {hint ? (
        <T variant="caption" tone="muted">
          {hint}
        </T>
      ) : null}
      {error ? (
        <T variant="caption" tone="danger">
          {error}
        </T>
      ) : null}
    </View>
  );
}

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
      onPress={() => onChange(!checked)}
      style={(state) => [
        styles.check,
        {
          backgroundColor: colors.surfaceRaised,
          borderColor: checked ? colors.accent : colors.line,
        },
        pressedStyle(state),
      ]}
    >
      <View
        style={[
          styles.box,
          { borderColor: checked ? colors.accent : colors.inkMuted },
          checked && { backgroundColor: colors.accent },
        ]}
      >
        {checked ? <Icon name="check" size={16} color={colors.accentInk} strokeWidth={3} /> : null}
      </View>
      <T variant="small" style={styles.flex}>
        {label}
      </T>
    </Pressable>
  );
}

/** − [count] + for amounts; the input turns red while the value is not valid. */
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
  return (
    <View style={[styles.stepper, { backgroundColor: colors.surfaceSunken }]}>
      <IconButton icon="minus" label={lessLabel} onPress={onLess} variant="raised" size={44} />
      <TextInput
        accessibilityLabel={inputLabel}
        value={value}
        onChangeText={onChangeText}
        keyboardType="decimal-pad"
        inputMode="decimal"
        selectTextOnFocus
        testID={testID}
        style={[styles.stepperInput, font(700), { color: invalid ? colors.danger : colors.ink }]}
      />
      <IconButton icon="plus" label={moreLabel} onPress={onMore} variant="raised" size={44} />
    </View>
  );
}

// --- choices --------------------------------------------------------------------------------

export type Option<V extends string> = {
  value: V;
  label: string;
  icon?: IconName;
  /** Two icons side by side (e.g. "Foto + tale"). */
  icons?: readonly IconName[];
  a11y?: string;
};

/**
 * Segmented control: sunken track, raised selected segment with ink text. `stacked` puts the
 * icon over the label (log modes). `role="tab"` for screen switches, "radio" for settings.
 */
export function Segmented<V extends string>({
  options,
  value,
  onChange,
  label,
  role = 'radio',
  stacked,
  disabled,
}: {
  options: readonly Option<V>[];
  value: V;
  onChange: (v: V) => void;
  label: string;
  role?: 'radio' | 'tab';
  stacked?: boolean;
  disabled?: boolean;
}) {
  const { colors, scheme } = useTheme();
  return (
    <View
      accessibilityRole={role === 'tab' ? 'tablist' : 'radiogroup'}
      accessibilityLabel={label}
      style={[styles.segments, { backgroundColor: colors.surfaceSunken }]}
    >
      {options.map((o) => {
        const selected = o.value === value;
        const fg = selected ? colors.ink : colors.inkMuted;
        const icons = o.icons ?? (o.icon ? [o.icon] : []);
        return (
          <Pressable
            key={o.value}
            accessibilityRole={role}
            accessibilityLabel={o.a11y ?? o.label}
            accessibilityState={{ selected, checked: selected, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            style={[
              styles.segment,
              stacked ? styles.segmentStacked : styles.segmentRow,
              selected && {
                backgroundColor: scheme === 'dark' ? colors.line : colors.surfaceRaised,
                ...(colors.shadow ? segmentShadow(colors.shadow) : {}),
              },
              disabled && !selected && styles.disabled,
            ]}
          >
            {icons.length ? (
              <View style={styles.segmentIcons}>
                {icons.map((ic) => (
                  <Icon
                    key={ic}
                    name={ic}
                    size={icons.length > 1 ? 18 : 20}
                    color={selected ? colors.accent : fg}
                  />
                ))}
              </View>
            ) : null}
            <Text
              style={[
                stacked ? TEXT.caption : TEXT.small,
                selected && font(700),
                { color: fg },
                styles.center,
              ]}
              numberOfLines={1}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function segmentShadow(color: string): ViewStyle {
  return {
    shadowColor: color,
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  };
}

/** Pills that wrap (meals, units). Selected = accent-soft with an accent border. */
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
      {showLabel ? <T variant="smallStrong">{label}</T> : null}
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityLabel={o.a11y ?? o.label}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => onChange(o.value)}
              style={(state) => [
                styles.chip,
                {
                  borderColor: selected ? colors.accent : colors.line,
                  backgroundColor: selected ? colors.accentSoft : colors.surfaceRaised,
                },
                pressedStyle(state),
              ]}
            >
              {selected ? (
                <Icon name="check" size={16} color={colors.accent} strokeWidth={2.5} />
              ) : null}
              <Text style={[TEXT.smallStrong, { color: selected ? colors.accent : colors.ink }]}>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// --- grouped lists (settings, search results) -----------------------------------------------

/** A card of rows separated by inset hairlines, with an optional heading and footnote. */
export function ListGroup({
  title,
  footer,
  children,
  testID,
}: {
  title?: string;
  footer?: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  const rows = Children.toArray(children).filter(isValidElement) as ReactElement[];
  return (
    <View style={styles.group} testID={testID}>
      {title ? (
        <T variant="smallStrong" tone="muted" accessibilityRole="header" style={styles.groupTitle}>
          {title}
        </T>
      ) : null}
      <Card padded={false}>
        {rows.map((row, i) => (
          <Fragment key={row.key ?? i}>
            {i > 0 ? <View style={[styles.separator, { backgroundColor: colors.line }]} /> : null}
            {row}
          </Fragment>
        ))}
      </Card>
      {footer ? (
        typeof footer === 'string' ? (
          <T variant="caption" tone="muted" style={styles.groupFooter}>
            {footer}
          </T>
        ) : (
          <View style={styles.groupFooter}>{footer}</View>
        )
      ) : null}
    </View>
  );
}

/** One settings-style row: icon well, label (+ sub-text), value or chevron or a control. */
export function ListRow({
  icon,
  label,
  sublabel,
  value,
  onPress,
  external,
  destructive,
  right,
  accessibilityLabel,
  accessibilityRole,
  disabled,
  testID,
}: {
  icon?: IconName;
  label: string;
  sublabel?: string;
  value?: string;
  onPress?: () => void;
  external?: boolean;
  destructive?: boolean;
  right?: ReactNode;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'link';
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const content = (
    <>
      {icon ? <IconWell icon={icon} size={32} tone={destructive ? 'danger' : 'accent'} /> : null}
      <View style={styles.flex}>
        <T variant="bodyStrong" tone={destructive ? 'danger' : 'ink'}>
          {label}
        </T>
        {sublabel ? (
          <T variant="caption" tone="muted">
            {sublabel}
          </T>
        ) : null}
      </View>
      {value ? (
        <T variant="small" tone="muted">
          {value}
        </T>
      ) : null}
      {right}
      {onPress && !right ? (
        <Icon name={external ? 'externalLink' : 'chevronRight'} size={18} color={colors.inkMuted} />
      ) : null}
    </>
  );
  if (!onPress) {
    return (
      <View style={styles.row} testID={testID}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole={accessibilityRole ?? 'button'}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.row,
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
 * A message box. `danger` for errors (read aloud), `success` for "Gemt", `info` for hints.
 * Optional title and actions (quiet buttons).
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
  return (
    <View
      accessibilityRole={isDanger ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
      testID={testID}
      style={[
        styles.alert,
        {
          backgroundColor: isDanger ? colors.dangerSoft : colors.accentSoft,
          borderColor: isDanger ? colors.danger : 'transparent',
        },
      ]}
    >
      <View style={styles.alertIcon}>
        <Icon name={icon} size={20} color={fg} />
      </View>
      <View style={[styles.flex, styles.alertBody]}>
        {title ? <T variant="bodyStrong">{title}</T> : null}
        {typeof children === 'string' ? <T variant="small">{children}</T> : children}
        {actions ? <View style={styles.alertActions}>{actions}</View> : null}
      </View>
    </View>
  );
}

/** An icon well, one sentence, one action. */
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
    <Card style={styles.empty} gap={SPACE.m}>
      <IconWell icon={icon} size={48} />
      {title ? (
        <T variant="heading" style={styles.center}>
          {title}
        </T>
      ) : null}
      <T variant="small" tone="muted" style={styles.center}>
        {text}
      </T>
      {action}
    </Card>
  );
}

export function Loading({ label }: { label: string }) {
  const { colors } = useTheme();
  return (
    <View accessibilityLabel={label} style={styles.loading}>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  tabular: { fontVariant: ['tabular-nums'] },
  page: {
    paddingHorizontal: GUTTER,
    paddingTop: SPACE.l,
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
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACE.m, minHeight: MIN_TOUCH },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: SPACE.m,
    paddingHorizontal: SPACE.xs,
  },
  brandMark: { alignItems: 'center', justifyContent: 'center' },
  card: { borderWidth: 1, borderRadius: RADIUS.card },
  unpadded: { overflow: 'hidden' },
  well: { alignItems: 'center', justifyContent: 'center' },
  button: {
    borderRadius: RADIUS.control,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: SPACE.s,
  },
  buttonText: { textAlign: 'center', flexShrink: 1 },
  disabled: { opacity: 0.5 },
  disabledStrong: { opacity: 0.35 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  iconButton: { alignItems: 'center', justifyContent: 'center' },
  field: { gap: SPACE.s },
  inputWrap: { justifyContent: 'center' },
  inputIcon: { position: 'absolute', left: 14, zIndex: 1 },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: RADIUS.control,
    paddingRight: SPACE.l,
    paddingVertical: SPACE.m,
    fontSize: 16,
  },
  multiline: { minHeight: 128, textAlignVertical: 'top', paddingTop: 14, lineHeight: 22 },
  check: {
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: RADIUS.control,
    paddingHorizontal: SPACE.l,
    paddingVertical: SPACE.m,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
  },
  box: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderRadius: 7,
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
  segments: { flexDirection: 'row', borderRadius: RADIUS.control, padding: 4, gap: 4 },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADIUS.control - 4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  segmentRow: { flexDirection: 'row', gap: 6 },
  segmentStacked: { paddingVertical: SPACE.s, gap: 4, minHeight: 60 },
  segmentIcons: { flexDirection: 'row', gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.s },
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  group: { gap: SPACE.s },
  groupTitle: { paddingHorizontal: SPACE.xs },
  groupFooter: { paddingHorizontal: SPACE.xs },
  // Inset to the text, past the 32 icon well (iOS settings style).
  separator: { height: StyleSheet.hairlineWidth, marginLeft: SPACE.l + 32 + SPACE.m },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    paddingHorizontal: SPACE.l,
    paddingVertical: SPACE.m,
  },
  alert: {
    flexDirection: 'row',
    gap: SPACE.m,
    borderRadius: RADIUS.control,
    borderWidth: 1,
    padding: SPACE.m,
  },
  alertIcon: { paddingTop: 1 },
  alertBody: { gap: 4 },
  alertActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: SPACE.l },
  empty: { alignItems: 'center', paddingVertical: SPACE.xxl },
  loading: { paddingVertical: 48 },
});
