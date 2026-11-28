import { type Per100gCore, type PortionUnit, nutritionForGrams } from '@mundfuld/shared';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { MenuPicker } from '@/components/menu-picker';
import { Stepper, T } from '@/components/ui';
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
  const options = [{ unit: 'g', grams: 1 }, ...units].map((u) => ({
    value: u.unit,
    label:
      u.unit === 'g'
        ? unitName('g', 1)
        : `${unitName(u.unit, 1)} (${formatDa(u.grams)} ${da.units.g})`,
  }));

  return (
    <View style={styles.box} accessibilityLabel={`${da.aiLog.amount.legend} ${name}`}>
      <T variant="smallStrong">{da.aiLog.amount.legend}</T>
      <Stepper
        value={countText}
        onChangeText={(t) => update(t)}
        onLess={() => update(stepCount(countText, unit, -1))}
        onMore={() => update(stepCount(countText, unit, 1))}
        lessLabel={da.aiLog.amount.less}
        moreLabel={da.aiLog.amount.more}
        inputLabel={`${da.aiLog.amount.count}, ${unitName(unit, 2)}`}
        invalid={!amount}
        testID="amount-count"
      />
      <MenuPicker
        options={options}
        value={unit}
        onChange={changeUnit}
        label={da.aiLog.amount.unit}
      />
      <T
        variant="small"
        tone={amount ? 'muted' : 'danger'}
        accessibilityLiveRegion="polite"
        testID="amount-preview"
        style={styles.tabular}
      >
        {amount && preview
          ? `${unit !== 'g' ? `≈ ${formatDa(amount.grams)} ${da.units.g} · ` : ''}${formatDa(preview.kcal, 0)} ${da.units.kcal} · ${formatDa(preview.protein)} ${da.units.g} ${da.review.protein}`
          : da.aiLog.amount.invalid}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12 },
  tabular: { fontVariant: ['tabular-nums'] },
});
