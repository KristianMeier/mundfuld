import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAX_WIDTH, RADIUS, SPACE } from '@/theme/tokens';
import { da } from '@/i18n/da';
import { useTheme } from '@/theme/use-theme';
import { IconButton, T } from './ui';

/**
 * Bottom sheet for short forms ("Gem som måltid", "Slet konto", "Indtast stregkoden").
 *
 * `native` presents a real iOS page sheet (UIModalPresentationPageSheet via RN's Modal):
 * system corner radius, the screen behind scales back, swipe down closes (onClose). Without
 * it the older drawn sheet is used (a backdrop + panel), kept for existing call sites.
 * The close button calls onClose; the keyboard never covers the field.
 */
export function Sheet({
  visible,
  title,
  onClose,
  children,
  native = false,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  native?: boolean;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const head = (
    <View style={styles.head}>
      <T variant="heading" accessibilityRole="header" style={styles.title}>
        {title}
      </T>
      <IconButton
        icon="close"
        label={da.common.close}
        onPress={onClose}
        variant="soft"
        size={36}
      />
    </View>
  );

  if (native) {
    return (
      <Modal
        visible={visible}
        presentationStyle="pageSheet"
        animationType="slide"
        allowSwipeDismissal
        onRequestClose={onClose}
      >
        <ScrollView
          style={{ backgroundColor: colors.surface }}
          contentContainerStyle={[styles.content, styles.nativeContent]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {head}
          {children}
        </ScrollView>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.panel,
            { backgroundColor: colors.surfaceRaised, paddingBottom: SPACE.xl + insets.bottom },
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: colors.line }]} />
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {head}
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8, 14, 12, 0.45)' },
  panel: {
    borderTopLeftRadius: RADIUS.plate,
    borderTopRightRadius: RADIUS.plate,
    maxHeight: '90%',
    width: '100%',
    maxWidth: MAX_WIDTH,
    alignSelf: 'center',
  },
  grabber: { width: 40, height: 5, borderRadius: 3, alignSelf: 'center', marginTop: SPACE.s },
  content: { padding: SPACE.xl, paddingTop: SPACE.m, gap: SPACE.l },
  nativeContent: { paddingTop: SPACE.xl, maxWidth: MAX_WIDTH, width: '100%', alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACE.m },
  title: { flex: 1, paddingTop: 6 },
});
