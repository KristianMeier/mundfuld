import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MIN_TOUCH, RADIUS } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Basic building blocks with the web's tokens (apps/web/src/styles.css). */

export function Screen({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <SafeAreaView
      style={[styles.flex, { backgroundColor: colors.surface }]}
      edges={['top', 'bottom']}
    >
      {/* iOS: scroll the focused field above the keyboard. Android resizes the window itself
          (softwareKeyboardLayoutMode "resize", Expo's default). */}
      <ScrollView
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Logo() {
  const { scheme } = useTheme();
  return (
    <Image
      source={
        scheme === 'dark'
          ? require('../../assets/logo-dark.png')
          : require('../../assets/logo-light.png')
      }
      style={styles.logo}
      resizeMode="contain"
      accessibilityRole="image"
      accessibilityLabel="Mundfuld.app"
    />
  );
}

export function Title({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
      {children}
    </Text>
  );
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  const { colors } = useTheme();
  return (
    <Text style={[styles.body, { color: muted ? colors.inkMuted : colors.ink }]}>{children}</Text>
  );
}

export function Card({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.card, { backgroundColor: colors.surfaceRaised, borderColor: colors.line }]}
    >
      {children}
    </View>
  );
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  busy,
  accessibilityLabel,
}: ButtonProps) {
  const { colors } = useTheme();
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary
          ? { backgroundColor: colors.accent }
          : { borderColor: colors.line, borderWidth: 1, backgroundColor: 'transparent' },
        (disabled || busy) && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      {busy ? <ActivityIndicator color={primary ? colors.accentInk : colors.ink} /> : null}
      <Text style={[styles.buttonText, { color: primary ? colors.accentInk : colors.ink }]}>
        {label}
      </Text>
    </Pressable>
  );
}

type FieldProps = TextInputProps & { label: string; hint?: string; error?: string | null };

export function TextField({ label, hint, error, style, ...input }: FieldProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.inkMuted}
        style={[
          styles.input,
          {
            color: colors.ink,
            backgroundColor: colors.surfaceRaised,
            borderColor: error ? colors.danger : colors.line,
          },
          style,
        ]}
        {...input}
      />
      {hint ? <Text style={[styles.hint, { color: colors.inkMuted }]}>{hint}</Text> : null}
      {error ? <Text style={[styles.hint, { color: colors.danger }]}>{error}</Text> : null}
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
      style={[
        styles.choice,
        {
          backgroundColor: colors.surfaceRaised,
          borderColor: checked ? colors.accent : colors.line,
        },
      ]}
    >
      <View
        style={[
          styles.box,
          { borderColor: checked ? colors.accent : colors.inkMuted },
          checked && { backgroundColor: colors.accent },
        ]}
      >
        {checked ? <Text style={{ color: colors.accentInk, fontWeight: '700' }}>✓</Text> : null}
      </View>
      <Text style={[styles.choiceText, { color: colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

export function Alert({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.alert, { borderColor: colors.danger }]}
    >
      <Text style={{ color: colors.ink }}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { padding: 20, gap: 20, maxWidth: 520, width: '100%', alignSelf: 'center' },
  logo: { width: 180, height: 40 },
  title: { fontSize: 26, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 22 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 8 },
  button: {
    minHeight: MIN_TOUCH,
    borderRadius: RADIUS,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  buttonText: { fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.6 },
  pressed: { opacity: 0.85 },
  field: { gap: 4 },
  label: { fontSize: 14, fontWeight: '600' },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: RADIUS,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  hint: { fontSize: 14 },
  choice: {
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: RADIUS,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  box: {
    width: 22,
    height: 22,
    borderWidth: 2,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceText: { flex: 1, fontSize: 15, lineHeight: 21 },
  alert: { borderWidth: 1, borderRadius: RADIUS, padding: 12 },
});
