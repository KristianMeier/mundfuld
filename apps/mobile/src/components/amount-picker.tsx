import { type Per100g, type PortionUnit, nutritionForGrams } from '@mundfuld/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { da } from '@/i18n/da';
import {
  type Amount,
  amountFrom,
  changeUnit,
  initialAmountState,
  stepAmount,
  unitName,
} from '@/lib/amount';
import { formatDa } from '@/lib/format';
import { MIN_TOUCH, RADIUS } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type Props = {
  per100g: Per100g;
  portionUnits: readonly PortionUnit[];
  initial?: Amount | null;
  /** The current amount, or null while the input is not a valid amount. */
  onChange: (a: Amount | null) => void;
};

/**
 * Amount in grams or a household unit ("2 skiver ≈ 90 g") with a live preview. The preview
 * is display only (nutritionForGrams from shared); the server computes what is saved.
 */
export function AmountPicker({ per100g, portionUnits, initial, onChange }: Props) {
  const { colors } = useTheme();
  const [state, setState] = useState(() => initialAmountState(portionUnits, initial));
  const amount = useMemo(() => amountFrom(state, portionUnits), [state, portionUnits]);
  const preview = nutritionForGrams(per100g, amount?.grams ?? 0);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => onChangeRef.current(amount), [amount]);

  const units = [{ unit: 'g', grams: 0 }, ...portionUnits];

  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: colors.ink }]}>{da.search.amount}</Text>
      <View style={styles.countRow}>
        <StepButton
          label="−"
          a11y={da.search.less}
          onPress={() => setState((s) => stepAmount(s, -1))}
        />
        <TextInput
          accessibilityLabel={da.search.count}
          value={state.countText}
          onChangeText={(t) => setState((s) => ({ ...s, countText: t }))}
          keyboardType="decimal-pad"
          selectTextOnFocus
          style={[
            styles.input,
            {
              color: colors.ink,
              backgroundColor: colors.surfaceRaised,
              borderColor: amount ? colors.line : colors.danger,
            },
          ]}
        />
        <StepButton
          label="+"
          a11y={da.search.more}
          onPress={() => setState((s) => stepAmount(s, 1))}
        />
      </View>
      <View style={styles.units} accessibilityRole="radiogroup" accessibilityLabel={da.search.unit}>
        {units.map((u) => {
          const selected = u.unit === state.unit;
          const text =
            u.unit === 'g' ? unitName('g') : `${unitName(u.unit)} (${formatDa(u.grams)} g)`;
          return (
            <Pressable
              key={u.unit}
              accessibilityRole="radio"
              accessibilityLabel={text}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => setState((s) => changeUnit(s, u.unit, portionUnits))}
              style={[
                styles.chip,
                {
                  borderColor: selected ? colors.accent : colors.line,
                  backgroundColor: selected ? colors.accent : colors.surfaceRaised,
                },
              ]}
            >
              <Text style={{ color: selected ? colors.accentInk : colors.ink, fontWeight: '600' }}>
                {text}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text
        style={{ color: colors.inkMuted }}
        accessibilityLiveRegion="polite"
        testID="amount-preview"
      >
        {amount
          ? `${state.unit !== 'g' ? `≈ ${formatDa(amount.grams)} g · ` : ''}${formatDa(preview.kcal, 0)} ${da.units.kcal} · ${formatDa(preview.protein)} g protein`
          : `${da.search.count}?`}
      </Text>
    </View>
  );
}

function StepButton({
  label,
  a11y,
  onPress,
}: {
  label: string;
  a11y: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={({ pressed }) => [
        styles.step,
        { borderColor: colors.line, backgroundColor: colors.surfaceRaised },
        pressed && { opacity: 0.85 },
      ]}
    >
      <Text style={{ color: colors.ink, fontSize: 22, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  label: { fontSize: 14, fontWeight: '600' },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
  units: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: RADIUS,
    justifyContent: 'center',
  },
});
