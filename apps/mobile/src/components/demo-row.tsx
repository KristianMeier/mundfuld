import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { da } from '@/i18n/da';
import { confirmEndDemo, demoRowText } from '@/lib/demo';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';
import { font } from '@/theme/type';
import { useTheme } from '@/theme/use-theme';
import { Icon } from './icon';
import { T } from './ui';

const t = da.diaryExtra.demo;

/**
 * F12 in the app: a compact inset row at the top of the diary for demo users –
 * "Prøveadgang – slettes om 23 t · Opret konto" (never "demo" in the UI, App Store 2.2). "Opret konto" works like the web's banner: confirm,
 * DELETE /api/me, sign out, sign-up.
 */
export function DemoRow() {
  const { user, api, signOut } = useSession();
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user?.isDemo) return null;

  async function create() {
    if (busy) return;
    setError(null);
    try {
      // "Sletter…" only once the user said yes – cancelling leaves the row as it was.
      await confirmEndDemo({ api, signOut, onConfirmed: () => setBusy(true) }, 'signup');
    } catch (err) {
      setError(err instanceof Error ? err.message : da.common.genericError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.row, { backgroundColor: colors.surfaceRaised }]} testID="demo-row">
      <Icon name="clock" size={16} color={colors.inkMuted} />
      <View style={styles.flex}>
        <T variant="footnote" tone="muted">
          {demoRowText(user.demoExpiresAt)}
        </T>
        {error ? (
          <T variant="footnote" tone="danger" accessibilityRole="alert">
            {error}
          </T>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.createLabel}
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        hitSlop={8}
        onPress={() => void create()}
        style={({ pressed }) => [styles.action, pressed && styles.pressed]}
      >
        <T variant="footnote" tone="accent" style={styles.strong}>
          {busy ? t.ending : t.create}
        </T>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.s,
    borderRadius: 14,
    paddingLeft: SPACE.l,
    paddingRight: SPACE.s,
    minHeight: 44,
  },
  flex: { flex: 1, paddingVertical: SPACE.s },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: SPACE.s },
  strong: font(600),
  pressed: { opacity: 0.5 },
});
