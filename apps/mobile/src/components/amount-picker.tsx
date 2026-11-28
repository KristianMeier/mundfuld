import { type Per100g, type PortionUnit, nutritionForGrams } from '@mundfuld/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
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
import { MenuPicker } from './menu-picker';
import { Stepper, T } from './ui';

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
  const [state, setState] = useState(() => initialAmountState(portionUnits, initial));
  const amount = useMemo(() => amountFrom(state, portionUnits), [state, portionUnits]);
  const preview = nutritionForGrams(per100g, amount?.grams ?? 0);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => onChangeRef.current(amount), [amount]);

  const units = [{ unit: 'g', grams: 0 }, ...portionUnits];
  const options = units.map((u) => ({
    value: u.unit,
    label: u.unit === 'g' ? unitName('g') : `${unitName(u.unit)} (${formatDa(u.grams)} g)`,
  }));

  return (
    <View style={styles.wrap}>
      <T variant="smallStrong">{da.search.amount}</T>
      <Stepper
        value={state.countText}
        onChangeText={(t) => setState((s) => ({ ...s, countText: t }))}
        onLess={() => setState((s) => stepAmount(s, -1))}
        onMore={() => setState((s) => stepAmount(s, 1))}
        lessLabel={da.search.less}
        moreLabel={da.search.more}
        inputLabel={da.search.count}
        invalid={!amount}
      />
      <MenuPicker
        options={options}
        value={state.unit}
        onChange={(u) => setState((s) => changeUnit(s, u, portionUnits))}
        label={da.search.unit}
      />
      <T
        variant="small"
        tone={amount ? 'muted' : 'danger'}
        accessibilityLiveRegion="polite"
        testID="amount-preview"
        style={styles.tabular}
      >
        {amount
          ? `${state.unit !== 'g' ? `≈ ${formatDa(amount.grams)} g · ` : ''}${formatDa(preview.kcal, 0)} ${da.units.kcal} · ${formatDa(preview.protein)} g protein`
          : da.review.enterAmount}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  tabular: { fontVariant: ['tabular-nums'] },
});
