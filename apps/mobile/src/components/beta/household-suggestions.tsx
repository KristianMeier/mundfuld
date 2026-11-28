import {
  type Meal,
  type SharedMealItem,
  type SharedMealSuggestion,
  nutritionForGrams,
} from '@mundfuld/shared';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Icon } from '@/components/icon';
import { MealPicker } from '@/log/meal-picker';
import { Button, ListGroup, type Option, Segmented, T } from '@/components/ui';
import { da } from '@/i18n/da';
import {
  PORTION_FACTORS,
  type Portion,
  type PortionFactor,
  expiryDay,
  factorText,
  portionTotals,
  scaledUnit,
} from '@/lib/beta-ui';
import { formatDa, formatDayDa } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { daInput, parseDaNumber } from '@/lib/review';
import { useSession } from '@/lib/session';
import { RADIUS, SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const t = da.household;
const FACTOR_OPTIONS: Option<PortionFactor>[] = PORTION_FACTORS.map((f) => ({
  value: f,
  label: `${factorText(f)}×`,
  a11y: t.portionLabel(factorText(f)),
}));

/**
 * Beta "household" in the diary: "Forslag fra din husstand" – meals other members shared with
 * me. Nothing is written into my diary until I adjust my own portion (½/1/1½/2× or grams per
 * item, untick what I did not have, choose the meal) and press "Gem i min dagbog"; "Nej tak"
 * removes the suggestion. kcal shown from the food data; the server computes again on save.
 */
export function HouseholdSuggestions({
  reloadKey,
  onSaved,
  onNotice,
}: {
  /** Changes when the diary reloads (focus), so new suggestions show up. */
  reloadKey: unknown;
  onSaved: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const { api } = useSession();
  const [suggestions, setSuggestions] = useState<SharedMealSuggestion[]>([]);

  useEffect(() => {
    let alive = true;
    api
      .incomingShares()
      .then((s) => {
        if (alive) setSuggestions(s);
      })
      .catch(() => {
        // A beta extra: the diary works without it.
        if (alive) setSuggestions([]);
      });
    return () => {
      alive = false;
    };
  }, [api, reloadKey]);

  if (suggestions.length === 0) return null;
  const remove = (id: string) => setSuggestions((l) => l.filter((x) => x.id !== id));
  return (
    <View style={styles.list} testID="household-suggestions">
      {suggestions.map((s) => (
        <Suggestion
          key={s.id}
          s={s}
          onSaved={() => {
            remove(s.id);
            onSaved(t.saved);
          }}
          onDismissed={() => {
            remove(s.id);
            onNotice(t.dismissed);
          }}
        />
      ))}
    </View>
  );
}

function Suggestion({
  s,
  onSaved,
  onDismissed,
}: {
  s: SharedMealSuggestion;
  onSaved: () => void;
  onDismissed: () => void;
}) {
  const { api } = useSession();
  const [portions, setPortions] = useState<Record<string, Portion>>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [factor, setFactor] = useState<PortionFactor>('1');
  const [meal, setMeal] = useState<Meal>(s.meal);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const portion = (i: SharedMealItem): Portion => portions[i.id] ?? { on: true, grams: i.grams };
  const gramsText = (i: SharedMealItem) => texts[i.id] ?? daInput(portion(i).grams ?? i.grams);

  function scale(f: PortionFactor) {
    setFactor(f);
    const nextP: Record<string, Portion> = {};
    const nextT: Record<string, string> = {};
    for (const i of s.items) {
      const g = Math.round(i.grams * Number(f));
      nextP[i.id] = { ...portion(i), grams: g };
      nextT[i.id] = daInput(g);
    }
    setPortions((p) => ({ ...p, ...nextP }));
    setTexts((x) => ({ ...x, ...nextT }));
  }

  function setGrams(i: SharedMealItem, text: string) {
    const n = parseDaNumber(text);
    setTexts((x) => ({ ...x, [i.id]: text }));
    setPortions((p) => ({ ...p, [i.id]: { ...portion(i), grams: n !== null && n > 0 ? n : null } }));
  }

  function toggle(i: SharedMealItem) {
    haptic.selection();
    setPortions((p) => ({ ...p, [i.id]: { ...portion(i), on: !portion(i).on } }));
  }

  async function save() {
    const chosen = s.items.map((item) => ({ item, p: portion(item) })).filter(({ p }) => p.on);
    if (chosen.length === 0) return setError(t.nothingSelected);
    if (chosen.some(({ p }) => p.grams === null || p.grams > 5000)) return setError(t.gramsInvalid);
    setBusy(true);
    setError(null);
    try {
      await api.acceptShare(s.id, {
        date: s.date,
        meal,
        items: chosen.map(({ item, p }) => ({
          itemId: item.id,
          grams: p.grams as number,
          ...scaledUnit(item, p.grams as number),
        })),
      });
      haptic.success();
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : da.common.genericError);
      setBusy(false);
    }
  }

  async function dismiss() {
    setBusy(true);
    try {
      await api.dismissShare(s.id);
      onDismissed();
    } catch (err) {
      setError(err instanceof Error ? err.message : da.common.genericError);
      setBusy(false);
    }
  }

  const total = portionTotals(s.items, portion);
  return (
    <ListGroup
      title={t.suggestionsTitle}
      testID="household-suggestion"
      footer={t.expires(expiryDay(s.expiresAt))}
    >
      <View style={styles.block}>
        <T variant="bodyStrong">
          {t.suggestionFrom(s.fromFirstName, da.diary.meals[s.meal], formatDayDa(s.date))}
        </T>
        <T variant="footnote" tone="muted">
          {t.suggestionHint}
        </T>
        <T variant="footnote" tone="muted">
          {t.portion}
        </T>
        <Segmented options={FACTOR_OPTIONS} value={factor} onChange={scale} label={t.portion} />
      </View>
      {s.items.map((i) => (
        <ItemRow
          key={i.id}
          item={i}
          portion={portion(i)}
          gramsText={gramsText(i)}
          onToggle={() => toggle(i)}
          onGrams={(text) => setGrams(i, text)}
        />
      ))}
      <View style={styles.block}>
        <T variant="smallStrong" style={styles.tabular} testID="suggestion-total">
          {`${formatDa(total.kcal, 0)} ${da.units.kcal} · ${formatDa(total.protein)} ${da.units.g} protein`}
        </T>
        <MealPicker value={meal} onChange={setMeal} label={t.saveTo} disabled={busy} />
        {error ? (
          <T variant="footnote" tone="danger" accessibilityRole="alert">
            {error}
          </T>
        ) : null}
        <Button
          label={busy ? t.saving : t.save}
          icon="check"
          busy={busy}
          onPress={() => void save()}
        />
        <Button
          label={t.dismiss}
          variant="quiet"
          align="center"
          disabled={busy}
          onPress={() => void dismiss()}
        />
      </View>
    </ListGroup>
  );
}

function ItemRow({
  item,
  portion,
  gramsText,
  onToggle,
  onGrams,
}: {
  item: SharedMealItem;
  portion: Portion;
  gramsText: string;
  onToggle: () => void;
  onGrams: (text: string) => void;
}) {
  const { colors } = useTheme();
  const kcal = nutritionForGrams(item.per100g, portion.grams ?? 0).kcal;
  return (
    <View style={styles.item}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={t.include(item.foodName)}
        accessibilityState={{ checked: portion.on }}
        onPress={onToggle}
        hitSlop={8}
        style={styles.check}
      >
        <Icon
          name={portion.on ? 'checkCircle' : 'circle'}
          size={24}
          color={portion.on ? colors.accent : colors.inkFaint}
        />
      </Pressable>
      <View style={styles.flex}>
        <T variant="body" numberOfLines={2} tone={portion.on ? 'ink' : 'muted'}>
          {item.foodName}
        </T>
        <T variant="footnote" tone="muted" style={styles.tabular}>
          {`${formatDa(kcal, 0)} ${da.units.kcal}`}
        </T>
      </View>
      <TextInput
        accessibilityLabel={t.gramsLabel(item.foodName)}
        value={gramsText}
        onChangeText={onGrams}
        editable={portion.on}
        keyboardType="decimal-pad"
        inputMode="decimal"
        selectTextOnFocus
        selectionColor={colors.accent}
        style={[
          styles.grams,
          {
            color: portion.grams === null ? colors.danger : colors.ink,
            backgroundColor: colors.surfaceSunken,
          },
        ]}
      />
      <T variant="footnote" tone="muted">
        {da.units.g}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  list: { gap: SPACE.xxl },
  block: { paddingHorizontal: SPACE.l, paddingVertical: SPACE.m, gap: SPACE.s },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    minHeight: 56,
    paddingVertical: SPACE.s,
    paddingHorizontal: SPACE.l,
  },
  check: { width: 28, alignItems: 'center' },
  grams: {
    width: 72,
    minHeight: 40,
    borderRadius: RADIUS.control,
    paddingHorizontal: SPACE.s,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
});
