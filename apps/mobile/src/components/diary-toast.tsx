import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Icon } from './icon';
import { T } from './ui';

/** How long a diary notice stays (DESIGN-APP.md: transient, like the system's own). */
export const NOTICE_MS = 5000;

export type Notice = {
  message: string;
  /** "Fortryd" after a delete. */
  action?: { label: string; accessibilityLabel?: string; onPress: () => void };
};

/**
 * A notice that hides itself after NOTICE_MS (or when replaced). VoiceOver reads it once.
 * With VoiceOver on, a notice with an action ("Fortryd") does not hide by itself – there is no
 * way to reach the button in 5 seconds (WCAG 2.2.1); it stays until replaced or used.
 */
export function useTransientNotice(ms = NOTICE_MS) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const screenReader = useRef(false);

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => {
        if (alive) screenReader.current = on;
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', (on: boolean) => {
      screenReader.current = on;
    });
    return () => {
      alive = false;
      sub?.remove();
    };
  }, []);

  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setNotice(null);
  }, []);

  const show = useCallback(
    (n: Notice | string) => {
      const next = typeof n === 'string' ? { message: n } : n;
      if (timer.current) clearTimeout(timer.current);
      setNotice(next);
      AccessibilityInfo.announceForAccessibility(next.message);
      timer.current = null;
      if (next.action && screenReader.current) return;
      timer.current = setTimeout(() => {
        timer.current = null;
        setNotice(null);
      }, ms);
    },
    [ms],
  );

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return { notice, show, hide };
}

/** Space the floating notice keeps from the bottom: tab bar + "Log mad" accessory. */
const ABOVE_TAB_BAR = 112;

/**
 * The notice floats above the tab bar (it stays visible wherever the diary is scrolled),
 * with an optional action button ("Fortryd").
 */
export function DiaryToast({ notice, onHide }: { notice: Notice | null; onHide: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  if (!notice) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: insets.bottom + ABOVE_TAB_BAR }]}
    >
      <View
        testID="notice"
        accessibilityLiveRegion="polite"
        style={[styles.toast, { backgroundColor: colors.surfaceRaised, shadowColor: '#000' }]}
      >
        <Icon name="check" size={16} color={colors.accent} />
        <T variant="small" style={styles.flex} numberOfLines={3}>
          {notice.message}
        </T>
        {notice.action ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={notice.action.accessibilityLabel ?? notice.action.label}
            hitSlop={8}
            onPress={() => {
              const act = notice.action;
              onHide();
              act?.onPress();
            }}
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          >
            <T variant="bodyStrong" tone="accent">
              {notice.action.label}
            </T>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: SPACE.l, right: SPACE.l, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    paddingVertical: SPACE.m,
    paddingHorizontal: SPACE.l,
    borderRadius: 22,
    maxWidth: 520,
    width: '100%',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  flex: { flex: 1 },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: SPACE.s },
  pressed: { opacity: 0.5 },
});
