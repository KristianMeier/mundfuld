import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAX_WIDTH, RADIUS, SPACE } from '@/theme/tokens';
import { da } from '@/i18n/da';
import { useTheme } from '@/theme/use-theme';
import { IconButton, T } from './ui';

/**
 * Bottom sheet for short forms (edit entry, "Gem som måltid"). The Android back button, the
 * close button and a tap on the backdrop call onClose. KeyboardAvoidingView with behavior
 * "padding" on both platforms: Expo apps are edge-to-edge on Android, so the window no longer
 * resizes for the keyboard (docs.expo.dev/guides/keyboard-handling).
 */
export function Sheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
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
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACE.m },
  title: { flex: 1, paddingTop: 6 },
});
