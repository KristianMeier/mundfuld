import { type Per100gCore, type PortionUnit, nutritionForGrams } from '@mundfuld/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { da } from '@/i18n/da';
import { formatDa } from '@/lib/format';
import {
  type Amount,
  amountFrom,
  convertCount,
  editorStart,
  stepCount,
  unitName,
} from '@/lib/review';
import { MIN_TOUCH, RADIUS } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type Props = {
  name: string;
  per100g: Per100gCore;
  /** The food's household units (GET /api/foods/:id); grams always work. */
  units: readonly PortionUnit[];
  initial: Amount;
  /** A valid amount, or null while the input is not a valid amount. */
  onChange: (amount: Amount | null) => void;
};

/**
 * "Ret mængde" on the review screen: a count in grams or in one of the food's household units
 * ("2 skiver ≈ 90 g") with a live preview – the app version of the web's AmountPicker.
 */
export function AmountEditor({ name, per100g, units, initial, onChange }: Props) {
  const { colors } = useTheme();
  const [start] = useState(() => editorStart(initial, units));
  const [unit, setUnit] = useState(start.unit);
  const [countText, setCountTextState] = useState(start.countText);
  const amount = amountFrom(countText, unit, units);

  function update(nextText: string, nextUnit = unit) {
    setCountTextState(nextText);
    onChange(amountFrom(nextText, nextUnit, units));
  }

  function changeUnit(next: string) {
    if (next === unit) return;
    const converted = convertCount(amount?.grams ?? null, next, units);
    setUnit(next);
    update(converted ?? countText, next);
  }

  const preview = amount ? nutritionForGrams(per100g, amount.grams) : null;
  const options = [{ unit: 'g', grams: 1 }, ...units];

  return (
    <View style={styles.box} accessibilityLabel={`${da.aiLog.amount.legend} ${name}`}>
      <Text style={[styles.label, { color: colors.ink }]}>{da.aiLog.amount.legend}</Text>
      <View style={styles.row}>
        <Step
          label="−"
          a11y={da.aiLog.amount.less}
          onPress={() => update(stepCount(countText, unit, -1))}
        />
        <TextInput
          accessibilityLabel={`${da.aiLog.amount.count}, ${unitName(unit, 2)}`}
          value={countText}
          onChangeText={(t) => update(t)}
          keyboardType="decimal-pad"
          inputMode="decimal"
          selectTextOnFocus
          style={[
            styles.input,
            {
              color: colors.ink,
              backgroundColor: colors.surfaceRaised,
              borderColor: amount ? colors.line : colors.danger,
            },
          ]}
          testID="amount-count"
        />
        <Step
          label="+"
          a11y={da.aiLog.amount.more}
          onPress={() => update(stepCount(countText, unit, 1))}
        />
      </View>
      <View
        style={styles.units}
        accessibilityRole="radiogroup"
        accessibilityLabel={da.aiLog.amount.unit}
      >
        {options.map((u) => {
          const selected = u.unit === unit;
          const label =
            u.unit === 'g'
              ? unitName('g', 1)
              : `${unitName(u.unit, 1)} (${formatDa(u.grams)} ${da.units.g})`;
          return (
            <Pressable
              key={u.unit}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={label}
              onPress={() => changeUnit(u.unit)}
              style={[
                styles.chip,
                {
                  borderColor: selected ? colors.accent : colors.line,
                  backgroundColor: selected ? colors.accent : colors.surfaceRaised,
                },
              ]}
            >
              <Text style={{ color: selected ? colors.accentInk : colors.ink, fontWeight: '600' }}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text
        accessibilityLiveRegion="polite"
        style={{ color: amount ? colors.inkMuted : colors.danger }}
        testID="amount-preview"
      >
        {amount && preview
          ? `${unit !== 'g' ? `≈ ${formatDa(amount.grams)} ${da.units.g} · ` : ''}${formatDa(preview.kcal, 0)} ${da.units.kcal} · ${formatDa(preview.protein)} ${da.units.g} ${da.review.protein}`
          : da.aiLog.amount.invalid}
      </Text>
    </View>
  );
}

function Step({ label, a11y, onPress }: { label: string; a11y: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={[styles.step, { borderColor: colors.line }]}
    >
      <Text style={[styles.stepText, { color: colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10 },
  label: { fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: RADIUS,
    paddingHorizontal: 12,
    fontSize: 18,
    textAlign: 'center',
  },
  step: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 22, fontWeight: '600' },
  units: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: RADIUS,
    justifyContent: 'center',
  },
});
