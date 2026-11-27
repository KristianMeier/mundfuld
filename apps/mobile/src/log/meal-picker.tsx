import { MEAL_ORDER, type Meal } from '@mundfuld/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { da } from '@/i18n/da';
import { MIN_TOUCH, RADIUS } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

export function MealPicker({ value, onChange }: { value: Meal; onChange: (m: Meal) => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.meals} accessibilityRole="radiogroup" accessibilityLabel={da.review.meal}>
      <Text style={[styles.label, { color: colors.ink }]}>{da.review.meal}</Text>
      <View style={styles.chips}>
        {MEAL_ORDER.map((m) => {
          const selected = m === value;
          return (
            <Pressable
              key={m}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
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
  meals: { gap: 8 },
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
