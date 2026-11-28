import { type Per100g, type PortionUnit, gramsFromUnit, nutritionForGrams } from '@mundfuld/shared';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { da } from '@/i18n/da';
import { formatDa } from '@/lib/format';
import { MenuPicker } from './menu-picker';
import { Stepper, T } from './ui';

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
      <T variant="smallStrong">{da.barcode.amount}</T>
      <Stepper
        value={countText}
        onChangeText={setCountText}
        onLess={() => step(-1)}
        onMore={() => step(1)}
        lessLabel={da.barcode.less}
        moreLabel={da.barcode.more}
        inputLabel={da.barcode.count}
        invalid={!amount}
      />
      <MenuPicker
        options={units.map((u) => ({ value: u.unit, label: u.label }))}
        value={unit}
        onChange={choose}
        label={da.barcode.unit}
      />
      <T
        variant="small"
        tone={amount ? 'muted' : 'danger'}
        accessibilityLiveRegion="polite"
        testID="barcode-amount-preview"
        style={styles.tabular}
      >
        {amount && preview
          ? `${unit !== 'g' ? `≈ ${formatDa(amount.grams)} g · ` : ''}${formatDa(preview.kcal, 0)} kcal · ${formatDa(preview.protein)} g protein`
          : da.barcode.amountInvalid}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  tabular: { fontVariant: ['tabular-nums'] },
});
