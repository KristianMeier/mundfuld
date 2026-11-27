import type { ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { da } from '@/i18n/da';
import { ApiError } from '@/lib/api';
import { MIN_TOUCH, RADIUS } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { clock } from './use-voice-recorder';

/** Small building blocks shared by the "Tal", "Billede" and "Billede + tale" panels. */

export type LogMode = 'voice' | 'photo' | 'photoVoice' | 'text';
export const LOG_MODES: readonly LogMode[] = ['voice', 'photo', 'photoVoice', 'text'];

/** The API error code and its Danish message (the server's own text when there is one). */
export function errorInfo(err: unknown): { message: string; code: string | null } {
  if (err instanceof ApiError) return { message: err.message, code: err.code };
  return { message: da.common.genericError, code: null };
}

export function ModeTabs({
  value,
  onChange,
  disabled,
}: {
  value: LogMode;
  onChange: (m: LogMode) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={da.aiLog.modes} style={styles.tabs}>
      {LOG_MODES.map((m) => {
        const selected = m === value;
        return (
          <Pressable
            key={m}
            accessibilityRole="tab"
            accessibilityState={{ selected, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => onChange(m)}
            style={[
              styles.tab,
              {
                borderColor: selected ? colors.accent : colors.line,
                backgroundColor: selected ? colors.accent : colors.surfaceRaised,
              },
              disabled && !selected && styles.disabled,
            ]}
          >
            <Text
              style={[styles.tabText, { color: selected ? colors.accentInk : colors.ink }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {da.aiLog.tabs[m]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The big round-dot/square record button (like the web). */
export function RecordButton({
  recording,
  label,
  onPress,
  disabled,
  testID,
}: {
  recording: boolean;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.record,
        { backgroundColor: recording ? colors.danger : colors.accent },
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <View
        style={[styles.dot, { backgroundColor: colors.accentInk, borderRadius: recording ? 3 : 8 }]}
      />
      <Text style={[styles.recordText, { color: colors.accentInk }]}>{label}</Text>
    </Pressable>
  );
}

export function RecordingTimer({ elapsed, max }: { elapsed: number; max: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.timerBox}>
      <Text
        accessibilityRole="timer"
        accessibilityLabel={`${da.aiLog.voice.timerLabel}: ${clock(elapsed)}`}
        style={[styles.timer, { color: colors.ink }]}
        testID="timer"
      >
        {clock(elapsed)}
        <Text style={[styles.timerMax, { color: colors.inkMuted }]}>{` / ${clock(max)}`}</Text>
      </Text>
      <View style={[styles.bar, { backgroundColor: colors.line }]}>
        <View
          style={[
            styles.barFill,
            { backgroundColor: colors.accent, width: `${Math.round((elapsed / max) * 100)}%` },
          ]}
        />
      </View>
      <Text style={{ color: colors.inkMuted }}>{da.aiLog.voice.maxHint(max)}</Text>
    </View>
  );
}

/** The current step ("Lytter…", "Skriver det ned…"), read aloud by screen readers. */
export function StepText({ text }: { text: string }) {
  const { colors } = useTheme();
  if (!text) return null;
  return (
    <Text
      accessibilityLiveRegion="polite"
      accessibilityRole="text"
      style={[styles.step, { color: colors.ink }]}
      testID="step"
    >
      {text}
    </Text>
  );
}

export function LinkButton({
  label,
  onPress,
  disabled,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.link, disabled && styles.disabled]}
      hitSlop={4}
    >
      <Text style={[styles.linkText, { color: colors.accent }]}>{label}</Text>
    </Pressable>
  );
}

/** An alert box with a title/message and optional actions. */
export function Problem({
  title,
  children,
  actions,
  testID,
}: {
  title?: string;
  children: ReactNode;
  actions?: ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.problem, { borderColor: colors.danger }]}
      testID={testID}
    >
      {title ? <Text style={[styles.problemTitle, { color: colors.ink }]}>{title}</Text> : null}
      <Text style={{ color: colors.ink, fontSize: 15, lineHeight: 21 }}>{children}</Text>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  );
}

/** Opens the app's page in the phone's settings (to turn a denied permission back on). */
export function OpenSettings() {
  return <LinkButton label={da.aiLog.openSettings} onPress={() => void Linking.openSettings()} />;
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 6 },
  tab: {
    flex: 1,
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: RADIUS,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
  record: {
    minHeight: 64,
    borderRadius: RADIUS,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 16,
  },
  dot: { width: 16, height: 16 },
  recordText: { fontSize: 18, fontWeight: '700' },
  timerBox: { alignItems: 'center', gap: 8 },
  timer: { fontSize: 32, fontWeight: '700', fontVariant: ['tabular-nums'] },
  timerMax: { fontSize: 16, fontWeight: '400' },
  bar: { height: 10, width: '100%', borderRadius: 5, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 5 },
  step: { textAlign: 'center', fontWeight: '600', fontSize: 16 },
  link: { minHeight: MIN_TOUCH, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontSize: 16, fontWeight: '600', textDecorationLine: 'underline' },
  problem: { borderWidth: 1, borderRadius: RADIUS, padding: 12, gap: 8 },
  problemTitle: { fontWeight: '700', fontSize: 16 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 },
});
