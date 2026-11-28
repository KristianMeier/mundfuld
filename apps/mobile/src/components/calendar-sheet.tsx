import { BottomSheet, DatePicker, Group, Host, Text, VStack } from '@expo/ui/swift-ui';
import {
  datePickerStyle,
  environment,
  font,
  padding,
  presentationDetents,
  presentationDragIndicator,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { StyleSheet } from 'react-native';
import { da } from '@/i18n/da';
import { parseLocalDate } from '@/lib/dates';
import { localDateString } from '@/lib/format';
import { useTheme } from '@/theme/use-theme';

type Props = {
  open: boolean;
  /** YYYY-MM-DD shown as selected. */
  date: string;
  onPick: (date: string) => void;
  onClose: () => void;
};

/**
 * The diary's calendar (DESIGN-APP.md "Diary date navigation"): the native graphical date
 * picker in a sheet with a medium detent and the grabber, over the diary – the plate does not
 * move. Picking a day closes the sheet.
 */
export function CalendarSheet({ open, date, onPick, onClose }: Props) {
  const { colors, scheme } = useTheme();
  return (
    <Host style={styles.host} colorScheme={scheme} seedColor={colors.accent}>
      <BottomSheet isPresented={open} onIsPresentedChange={(v) => !v && onClose()}>
        <Group
          modifiers={[
            presentationDetents(['medium', 'large']),
            presentationDragIndicator('visible'),
          ]}
        >
          <VStack spacing={8} modifiers={[padding({ all: 16 })]}>
            <Text modifiers={[font({ textStyle: 'headline' })]}>
              {da.diaryExtra.calendarTitle}
            </Text>
            <DatePicker
              selection={parseLocalDate(date)}
              displayedComponents={['date']}
              onDateChange={(d) => onPick(localDateString(d))}
              modifiers={[
                datePickerStyle('graphical'),
                environment('locale', 'da_DK'),
                tint(colors.accent),
              ]}
            />
          </VStack>
        </Group>
      </BottomSheet>
    </Host>
  );
}

// The host only carries the sheet; it takes no room in the diary.
const styles = StyleSheet.create({ host: { position: 'absolute', width: 0, height: 0 } });
