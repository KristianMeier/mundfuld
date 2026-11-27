import { MEAL_ORDER, type Meal } from '@mundfuld/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { da } from '@/i18n/da';
import { MIN_TOUCH, RADIUS } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Chooses one of the four meals (radio chips, touch targets ≥ 48). */
export function MealChips({
  value,
  onChange,
  label,
}: {
  value: Meal;
  onChange: (m: Meal) => void;
  label: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {MEAL_ORDER.map((m) => {
          const selected = m === value;
          return (
            <Pressable
              key={m}
              accessibilityRole="radio"
              accessibilityLabel={da.diary.meals[m]}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => onChange(m)}
              style={[
                styles.chip,
                {
                  borderColor: selected ? colors.accent : colors.line,
                  backgroundColor: selected ? colors.accent : colors.surfaceRaised,
                },
              ]}
            >
              <Text style={{ color: selected ? colors.accentInk : colors.ink, fontWeight: '600' }}>
                {da.diary.meals[m]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  label: { fontSize: 14, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: RADIUS,
    justifyContent: 'center',
  },
});
