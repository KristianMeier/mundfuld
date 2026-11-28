import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { da } from '@/i18n/da';
import { MAX_WIDTH, RADIUS, SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Mark } from './icon';
import { T } from './ui';

/**
 * Login / sign-up (DESIGN-APP.md "Login / sign-up"): a full-bleed brand screen – the mark and
 * wordmark on the spruce plate colour – with the form on a card. `below` is shown on the
 * spruce background under the card ("Prøv uden at oprette konto").
 */
export function BrandScreen({
  title,
  children,
  below,
  testID,
}: {
  /** The screen's heading (read as a header), e.g. "Log ind". */
  title: string;
  children: ReactNode;
  below?: ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.plate }]} testID={testID}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        <View style={styles.brand}>
          <Mark size={76} color={colors.plateInk} />
          <T variant="largeTitle" tone="plateInk" style={styles.center} accessibilityRole="text">
            {da.appName}
          </T>
          <T tone="plateMuted" style={styles.center}>
            {da.auth.brandHeadline}
          </T>
        </View>
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <T variant="title3" accessibilityRole="header">
            {title}
          </T>
          {children}
        </View>
        {below ? <View style={styles.below}>{below}</View> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  content: {
    padding: SPACE.xl,
    gap: SPACE.xl,
    width: '100%',
    maxWidth: MAX_WIDTH,
    alignSelf: 'center',
  },
  brand: { alignItems: 'center', gap: SPACE.s, paddingTop: SPACE.xxl, paddingBottom: SPACE.m },
  card: { borderRadius: RADIUS.card, padding: SPACE.xl, gap: SPACE.l },
  below: { gap: SPACE.m, paddingBottom: SPACE.xl },
});
