import type { DiaryDay } from '@mundfuld/shared';
import {
  BottomSheet,
  Button,
  Form,
  Group,
  Host,
  LabeledContent,
  Section,
  Text,
} from '@expo/ui/swift-ui';
import {
  monospacedDigit,
  presentationDetents,
  presentationDragIndicator,
} from '@expo/ui/swift-ui/modifiers';
import { useRef } from 'react';
import { StyleSheet } from 'react-native';
import { da } from '@/i18n/da';
import { plateDetailRows } from '@/lib/plate-summary';
import { useTheme } from '@/theme/use-theme';

const p = da.diaryExtra.plate;

type Props = {
  open: boolean;
  day: DiaryDay | null;
  burned: number;
  onClose: () => void;
  onEditGoals: () => void;
};

/**
 * Tapping the plate (DESIGN-APP.md "I dag"): a small native sheet with every number eaten
 * against its goal – a system grouped form with a medium detent, so it reads like Health.
 */
export function PlateDetailSheet({ open, day, burned, onClose, onEditGoals }: Props) {
  const { colors, scheme } = useTheme();
  const rows = day ? plateDetailRows(day, burned) : null;
  // 'Ret dine mål' opens the goals sheet only after this sheet is gone (one sheet at a time).
  const editAfterDismiss = useRef(false);
  return (
    <Host style={styles.host} colorScheme={scheme} seedColor={colors.accent}>
      <BottomSheet isPresented={open && !!rows} onIsPresentedChange={(v) => !v && onClose()}
        onDismiss={() => {
          if (!editAfterDismiss.current) return;
          editAfterDismiss.current = false;
          onEditGoals();
        }}
      >
        <Group modifiers={[presentationDetents(['medium']), presentationDragIndicator('visible')]}>
          {rows ? (
            <Form>
              <Section title={p.detailTitle}>
                {rows.energy.map((r) => (
                  <LabeledContent key={r.label} label={r.label}>
                    <Text modifiers={[monospacedDigit()]}>{r.value}</Text>
                  </LabeledContent>
                ))}
              </Section>
              <Section>
                {rows.macros.map((r) => (
                  <LabeledContent key={r.label} label={r.label}>
                    <Text modifiers={[monospacedDigit()]}>{r.value}</Text>
                  </LabeledContent>
                ))}
              </Section>
              <Section>
                <Button
                  label={p.editGoals}
                  systemImage="target"
                  onPress={() => {
                    editAfterDismiss.current = true;
                    onClose();
                  }}
                />
              </Section>
            </Form>
          ) : (
            <Text>{da.common.loading}</Text>
          )}
        </Group>
      </BottomSheet>
    </Host>
  );
}

const styles = StyleSheet.create({ host: { position: 'absolute', width: 0, height: 0 } });
