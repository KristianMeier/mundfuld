import { type Per100g, type PortionUnit, gramsFromUnit, nutritionForGrams } from '@mundfuld/shared';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { da } from '@/i18n/da';
import { formatDa } from '@/lib/format';
import { MIN_TOUCH, RADIUS } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Amount to save: grams plus the household unit it was chosen in (if any). */
export type BarcodeAmount = { grams: number; unit: string | null; unitCount: number | null };

/** "1,5" or "1.5" → 1.5; anything else → null. */
export function parseBarcodeCount(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

/** Pure amount computation (tested separately): null when the amount is not 0 < g ≤ 5000. */
export function barcodeAmountFor(
  countText: string,
  unit: string,
  units: readonly PortionUnit[],
): BarcodeAmount | null {
  const count = parseBarcodeCount(countText);
  if (count === null || count <= 0) return null;
  if (unit === 'g') return count <= 5000 ? { grams: count, unit: null, unitCount: null } : null;
  const per = units.find((u) => u.unit === unit)?.grams;
  if (per === undefined) return null;
  const grams = gramsFromUnit(count, per);
  return grams > 0 && grams <= 5000 && count <= 100 ? { grams, unit, unitCount: count } : null;
}

type Props = {
  per100g: Per100g;
  portionUnits: readonly PortionUnit[];
  /** Start with one of this unit if the product has it (e.g. OFF's "portion"), else 100 g. */
  initialUnit?: string | null;
  onChange(amount: BarcodeAmount | null): void;
};

/**
 * Minimal amount input for the barcode screen: count + unit (gram or the product's portion
 * units) with a live kcal/protein preview. Step 11.2 builds the shared picker for search.
 */
export function BarcodeAmountInput({ per100g, portionUnits, initialUnit, onChange }: Props) {
  const { colors } = useTheme();
  const startUnit =
    initialUnit && portionUnits.some((u) => u.unit === initialUnit) ? initialUnit : 'g';
  const [unit, setUnit] = useState(startUnit);
  const [countText, setCountText] = useState(startUnit === 'g' ? '100' : '1');

  const amount = useMemo(
    () => barcodeAmountFor(countText, unit, portionUnits),
    [countText, unit, portionUnits],
  );
  useEffect(() => onChange(amount), [amount, onChange]);

  const preview = amount ? nutritionForGrams(per100g, amount.grams) : null;
  const units: { unit: string; label: string }[] = [
    { unit: 'g', label: da.barcode.unitNames['g'] ?? 'gram' },
    ...portionUnits.map((u) => ({
      unit: u.unit,
      label: `${da.barcode.unitNames[u.unit] ?? u.unit} (${formatDa(u.grams)} g)`,
    })),
  ];

  function step(delta: number) {
    const c = parseBarcodeCount(countText) ?? 0;
    const size = unit === 'g' ? 10 : 1;
    const next = Math.max(size, c + delta * size);
    setCountText(String(next).replace('.', ','));
  }

  function choose(u: string) {
    if (u === unit) return;
    setUnit(u);
    setCountText(u === 'g' ? '100' : '1');
  }

  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: colors.ink }]}>{da.barcode.amount}</Text>
      <View style={styles.row}>
        <StepButton label="−" a11y={da.barcode.less} onPress={() => step(-1)} />
        <TextInput
          accessibilityLabel={da.barcode.count}
          value={countText}
          onChangeText={setCountText}
          keyboardType="decimal-pad"
          style={[
            styles.input,
            {
              color: colors.ink,
              backgroundColor: colors.surfaceRaised,
              borderColor: amount ? colors.line : colors.danger,
            },
          ]}
        />
        <StepButton label="+" a11y={da.barcode.more} onPress={() => step(1)} />
      </View>
      <View
        style={styles.units}
        accessibilityRole="radiogroup"
        accessibilityLabel={da.barcode.unit}
      >
        {units.map((u) => {
          const selected = u.unit === unit;
          return (
            <Pressable
              key={u.unit}
              accessibilityRole="radio"
              accessibilityState={{ selected, checked: selected }}
              accessibilityLabel={u.label}
              onPress={() => choose(u.unit)}
              style={[
                styles.chip,
                {
                  borderColor: selected ? colors.accent : colors.line,
                  backgroundColor: selected ? colors.accent : colors.surfaceRaised,
                },
              ]}
            >
              <Text style={{ color: selected ? colors.accentInk : colors.ink, fontWeight: '600' }}>
                {u.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text
        style={{ color: amount ? colors.inkMuted : colors.danger }}
        accessibilityLiveRegion="polite"
        testID="barcode-amount-preview"
      >
        {amount && preview
          ? `${unit !== 'g' ? `≈ ${formatDa(amount.grams)} g · ` : ''}${formatDa(preview.kcal, 0)} kcal · ${formatDa(preview.protein)} g protein`
          : da.barcode.amountInvalid}
      </Text>
    </View>
  );
}

function StepButton({ label, a11y, onPress }: { label: string; a11y: string; onPress(): void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={[styles.step, { borderColor: colors.line }]}
    >
      <Text style={{ color: colors.ink, fontSize: 22, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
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
  units: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
});
