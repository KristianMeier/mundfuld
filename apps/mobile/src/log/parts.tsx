import { type ReactNode, useRef } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '@/components/icon';
import { Alert, Button, type Option, Segmented, T, useAnnounce } from '@/components/ui';
import { da } from '@/i18n/da';
import { ApiError } from '@/lib/api';
import { SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { haptic } from '@/lib/haptics';
import { LEVEL_SAMPLES, clock } from './use-voice-recorder';

/** Small building blocks shared by the "Tal", "Foto" and "Foto + tale" panels. */

export type LogMode = 'voice' | 'photo' | 'photoVoice' | 'text';
export const LOG_MODES: readonly LogMode[] = ['voice', 'photo', 'photoVoice', 'text'];

const MODE_OPTIONS: readonly Option<LogMode>[] = [
  { value: 'voice', label: da.aiLog.tabs.voice, icon: 'mic' },
  { value: 'photo', label: da.aiLog.tabs.photo, icon: 'camera' },
  { value: 'photoVoice', label: da.aiLog.tabs.photoVoice, icons: ['camera', 'mic'] },
  { value: 'text', label: da.aiLog.tabs.text, icon: 'keyboard' },
];

/** The API error code and its Danish message (the server's own text when there is one). */
export function errorInfo(err: unknown): { message: string; code: string | null } {
  if (err instanceof ApiError) return { message: err.message, code: err.code };
  return { message: da.common.genericError, code: null };
}

/** Log modes as an icon segmented control (icon over label). */
export function ModeTabs({
  value,
  onChange,
  disabled,
}: {
  value: LogMode;
  onChange: (m: LogMode) => void;
  disabled?: boolean;
}) {
  return (
    <Segmented
      options={MODE_OPTIONS}
      value={value}
      onChange={onChange}
      label={da.aiLog.modes}
      role="tab"
      stacked
      disabled={disabled}
    />
  );
}

/** The big round record button: a mic, or a stop square while recording. */
export function RecordButton({
  recording,
  label,
  onPress,
  disabled,
  testID,
  onHoldStart,
  onHoldEnd,
  hint,
}: {
  recording: boolean;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  /** Hold to talk (DESIGN-APP.md): a long press starts, letting go stops. Tap still toggles. */
  onHoldStart?: () => void;
  onHoldEnd?: () => void;
  hint?: string;
}) {
  const { colors } = useTheme();
  const held = useRef(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      {...(hint ? { accessibilityHint: hint } : {})}
      disabled={disabled}
      onPress={() => {
        haptic.light();
        onPress();
      }}
      {...(onHoldStart && !recording
        ? {
            delayLongPress: 350,
            onLongPress: () => {
              held.current = true;
              haptic.light();
              onHoldStart();
            },
          }
        : {})}
      onPressOut={() => {
        if (!held.current) return;
        held.current = false;
        haptic.light();
        onHoldEnd?.();
      }}
      testID={testID}
      style={({ pressed }) => [styles.record, pressed && styles.pressed]}
    >
      <View
        style={[
          styles.recordCircle,
          { backgroundColor: recording ? colors.danger : colors.accent },
          recording && { borderColor: colors.dangerSoft },
          !recording && { borderColor: colors.accentSoft },
          disabled && styles.disabled,
        ]}
      >
        {/* No spinner here: StepText is the one progress indicator. */}
        <Icon name={recording ? 'stop' : 'mic'} size={36} color={colors.accentInk} />
      </View>
      <T variant="bodyStrong" style={styles.center}>
        {label}
      </T>
    </Pressable>
  );
}

export function RecordingTimer({
  elapsed,
  max,
  levels,
}: {
  elapsed: number;
  max: number;
  /** The live audio level (useVoiceRecorder().levels). */
  levels?: readonly number[];
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.timerBox}>
      {levels ? <LevelMeter levels={levels} /> : null}
      <T
        variant="title"
        accessibilityRole="timer"
        accessibilityLabel={`${da.aiLog.voice.timerLabel}: ${clock(elapsed)}`}
        style={styles.tabular}
        testID="timer"
      >
        {clock(elapsed)}
        <T variant="body" tone="muted">{` / ${clock(max)}`}</T>
      </T>
      <View style={[styles.bar, { backgroundColor: colors.surfaceSunken }]}>
        <View
          style={[
            styles.barFill,
            { backgroundColor: colors.danger, width: `${Math.round((elapsed / max) * 100)}%` },
          ]}
        />
      </View>
      <T variant="caption" tone="muted">
        {da.aiLog.voice.maxHint(max)}
      </T>
    </View>
  );
}

/**
 * A live level meter while recording (like Voice Memos): one bar per 100 ms sample, newest on
 * the right. Decorative – the timer carries the information for VoiceOver.
 */
export function LevelMeter({ levels }: { levels: readonly number[] }) {
  const { colors } = useTheme();
  const padded = [...Array<number>(Math.max(0, LEVEL_SAMPLES - levels.length)).fill(0), ...levels];
  return (
    <View
      style={styles.meter}
      testID="level-meter"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {padded.map((l, i) => (
        <View
          key={i}
          style={[
            styles.meterBar,
            { backgroundColor: colors.danger, height: 4 + Math.round(l * 36), opacity: l ? 1 : 0.35 },
          ]}
        />
      ))}
    </View>
  );
}

/** The current step ("Lytter…", "Skriver det ned…"), announced by VoiceOver when it changes. */
export function StepText({ text }: { text: string }) {
  const { colors } = useTheme();
  useAnnounce(text);
  if (!text) return null;
  return (
    <View style={styles.step}>
      <ActivityIndicator color={colors.accent} size="small" />
      <T
        variant="smallStrong"
        accessibilityLiveRegion="polite"
        accessibilityRole="text"
        testID="step"
      >
        {text}
      </T>
    </View>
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
  return (
    <Button
      label={label}
      onPress={onPress}
      variant="quiet"
      {...(disabled ? { disabled } : {})}
      {...(accessibilityLabel ? { accessibilityLabel } : {})}
    />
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
  return (
    <Alert {...(title ? { title } : {})} actions={actions} testID={testID}>
      {children}
    </Alert>
  );
}

/** Opens the app's page in the phone's settings (to turn a denied permission back on). */
export function OpenSettings() {
  return <LinkButton label={da.aiLog.openSettings} onPress={() => void Linking.openSettings()} />;
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  tabular: { fontVariant: ['tabular-nums'] },
  disabled: { opacity: 0.6 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  record: { alignItems: 'center', gap: SPACE.m, alignSelf: 'center', paddingVertical: SPACE.s },
  recordCircle: {
    width: 104,
    height: 104,
    borderRadius: 52,
    borderWidth: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerBox: { alignItems: 'center', gap: SPACE.s },
  bar: { height: 6, width: '100%', borderRadius: 3, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  meter: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    alignSelf: 'stretch',
  },
  meterBar: { width: 4, borderRadius: 2 },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.s,
  },
});
