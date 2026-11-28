import {
  type DiaryDay,
  type DiaryEntry,
  type FoodDetail,
  MEAL_ORDER,
  type Meal,
} from '@mundfuld/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { AmountPicker } from '@/components/amount-picker';
import { SourceInfo } from '@/components/source-info';
import { useBetaFlags } from '@/lib/beta-flags';
import { Alert, Button, T } from '@/components/ui';
import { da } from '@/i18n/da';
import { type Amount, entryAmountText } from '@/lib/amount';
import { dateParam } from '@/lib/dates';
import { diaryCache } from '@/lib/diary-cache';
import { diaryEvents } from '@/lib/diary-events';
import { localDateString } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { DIARY_HREF } from '@/lib/routes';
import { useSession } from '@/lib/session';
import { MealPicker } from '@/log/meal-picker';
import { SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const t = da.diaryNav;

function findEntry(day: DiaryDay | null, id: string | undefined): DiaryEntry | null {
  if (!day || !id) return null;
  return MEAL_ORDER.flatMap((m) => day.meals[m].entries).find((e) => e.id === id) ?? null;
}

function close() {
  if (router.canGoBack()) router.back();
  else router.replace(DIARY_HREF);
}

/**
 * "Ret mængde" (DESIGN-APP.md): a form sheet over the diary with a medium and a large detent
 * and the grabber. `?id=<entry>&dato=YYYY-MM-DD`. The entry comes from the diary cache at once
 * (no spinner – name, amount and buttons show immediately), else from the day's diary; the
 * portion units from the food; PATCH /api/diary/entries/:id, then the sheet closes and the
 * diary reloads when it comes back into view. A delete hands the entry to the diary, which
 * offers "Fortryd".
 */
export default function EntrySheet() {
  const { api, user } = useSession();
  const { colors } = useTheme();
  const sourcesOn = useBetaFlags().has('sources');
  const params = useLocalSearchParams<{ id?: string; dato?: string }>();
  const date = dateParam(params.dato, localDateString());
  // The diary opened this sheet from a day it had on screen, so the cache has the entry.
  const userId = user?.id;
  const cached = useMemo(
    () => (userId ? findEntry(diaryCache().get(userId, date), params.id) : null),
    [userId, date, params.id],
  );
  const [loaded, setLoaded] = useState<DiaryEntry | null>(null);
  const entry = loaded ?? cached;
  const [food, setFood] = useState<FoodDetail | null>(null);
  const [amount, setAmount] = useState<Amount | null>(null);
  /** The meal the user picked; until then the entry's own. */
  const [chosenMeal, setMeal] = useState<Meal | null>(null);
  const meal = chosenMeal ?? entry?.meal ?? 'breakfast';
  const cachedFoodId = cached?.foodId;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void (async () => {
      try {
        let foodId = cachedFoodId;
        if (!foodId) {
          const found = findEntry(await api.getDiary(date), params.id);
          if (!alive) return;
          if (!found) return setError(da.common.genericError);
          setLoaded(found);
          foodId = found.foodId;
        }
        const detail = await api.foodDetail(foodId);
        if (alive) setFood(detail);
      } catch (err) {
        if (alive) setError(messageOf(err));
      }
    })();
    return () => {
      alive = false;
    };
  }, [api, userId, cachedFoodId, date, params.id]);

  async function save() {
    if (!entry || !amount) return;
    setBusy(true);
    setError(null);
    try {
      await api.patchEntry(entry.id, { ...amount, meal });
      haptic.success();
      close();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  async function remove() {
    if (!entry) return;
    haptic.warning();
    setBusy(true);
    setError(null);
    try {
      await api.deleteEntry(entry.id);
      // The diary offers 'Fortryd' when it comes back into view.
      diaryEvents.deleted(entry);
      close();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.surface }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <View style={styles.head}>
        <View style={styles.titleRow}>
          <T variant="title3" accessibilityRole="header" numberOfLines={3} style={styles.flex}>
            {entry?.foodName ?? t.editAmount}
          </T>
          {sourcesOn && entry ? <SourceInfo foodId={entry.foodId} name={entry.foodName} /> : null}
        </View>
        {entry ? (
          <T variant="footnote" tone="muted">
            {entryAmountText(entry)}
          </T>
        ) : null}
      </View>
      {error ? <Alert>{error}</Alert> : null}
      {entry ? (
        <>
          {food ? (
            <AmountPicker
              key={entry.id}
              per100g={food.per100g}
              portionUnits={food.portionUnits}
              initial={{ grams: entry.grams, unit: entry.unit, unitCount: entry.unitCount }}
              onChange={setAmount}
            />
          ) : (
            <T variant="small" tone="muted" testID="units-loading">
              {da.aiLog.amount.loadingUnits}
            </T>
          )}
          <MealPicker value={meal} onChange={setMeal} label={t.edit.meal} disabled={busy} />
          <Button
            label={busy ? da.review.saving : t.edit.save}
            icon="check"
            onPress={() => void save()}
            disabled={!amount}
            busy={busy}
          />
          <Button
            label={t.edit.delete}
            icon="trash"
            variant="danger"
            onPress={() => void remove()}
            disabled={busy}
          />
        </>
      ) : null}
    </ScrollView>
  );
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : da.common.genericError;
}

const styles = StyleSheet.create({
  content: { padding: SPACE.xl, paddingTop: SPACE.xxl, gap: SPACE.l },
  head: { gap: 2 },
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACE.s },
});
