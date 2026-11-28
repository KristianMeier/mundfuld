import { type FoodDetail, type Meal, Meal as MealSchema, mealForTime } from '@mundfuld/shared';
import { type Href, router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AmountPicker } from '@/components/amount-picker';
import { SourceInfo } from '@/components/source-info';
import { Alert, Button, Card, Header, IconButton, Screen, T } from '@/components/ui';
import { da } from '@/i18n/da';
import type { Amount } from '@/lib/amount';
import { useBetaFlags } from '@/lib/beta-flags';
import { dateParam } from '@/lib/dates';
import { formatDa, localDateString } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { completePick, isPicking } from '@/lib/pick-store';
import { DIARY_HREF } from '@/lib/routes';
import { searchNotice } from '@/lib/search-notice';
import { useSession } from '@/lib/session';
import { MealPicker } from '@/log/meal-picker';
import { SPACE } from '@/theme/tokens';
import type { SearchMode } from './search-screen';

const t = da.search;

/** Where the food detail is pushed in each search's own stack. */
const FOOD_PATH: Record<SearchMode, string> = {
  tab: '/search/food',
  add: '/add/food',
  pick: '/pick/food',
};

/** The food detail for a search result (`?id=&navn=&dato=&maaltid=&fav=1`). */
export function foodHref(
  mode: SearchMode,
  params: { id: string; name: string; dato: string; maaltid: Meal; fav: boolean },
): Href {
  return {
    pathname: FOOD_PATH[mode],
    params: {
      id: params.id,
      navn: params.name,
      dato: params.dato,
      maaltid: params.maaltid,
      fav: params.fav ? '1' : '0',
    },
  } as Href;
}

/**
 * A food from the search (DESIGN-APP.md "Søg"): a pushed screen with the system back button
 * and edge swipe. Amount, meal and "Gem i dagbogen" (logSource 'search'); in pick mode "Vælg"
 * hands the food back to the review. In the sheets (add/pick) a save closes the whole sheet;
 * on the Søg tab it pops back to the list, which says where the food went.
 */
export function FoodDetailScreen({ mode }: { mode: SearchMode }) {
  const { api } = useSession();
  const navigation = useNavigation();
  const sourcesOn = useBetaFlags().has('sources');
  const params = useLocalSearchParams<{
    id?: string;
    navn?: string;
    dato?: string;
    maaltid?: string;
    fav?: string;
  }>();
  const date = mode === 'tab' ? localDateString() : dateParam(params.dato, localDateString());
  const [pickMode] = useState(() => mode === 'pick' && isPicking());
  const [meal, setMeal] = useState<Meal>(() => {
    const m = MealSchema.safeParse(params.maaltid);
    return m.success ? m.data : mealForTime(new Date());
  });
  const [food, setFood] = useState<FoodDetail | null>(null);
  const [fav, setFav] = useState(params.fav === '1');
  const [amount, setAmount] = useState<Amount | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = params.id;
    if (!id) return setError(da.common.genericError);
    let alive = true;
    api.foodDetail(id).then(
      (d) => alive && setFood(d),
      (err: unknown) => alive && setError(messageOf(err)),
    );
    return () => {
      alive = false;
    };
  }, [api, params.id]);

  /** Closes the add/pick sheet (the parent stack pops the whole sheet). */
  function closeSheet() {
    const parent = navigation.getParent();
    if (parent?.canGoBack()) parent.goBack();
    else if (mode === 'add') router.replace(DIARY_HREF);
    else if (router.canGoBack()) router.back();
  }

  async function toggleFavorite(f: FoodDetail) {
    try {
      await api.setFavorite(f.id, !fav);
      haptic.selection();
      setFav(!fav);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  async function save(f: FoodDetail) {
    if (!amount) return;
    setBusy(true);
    setError(null);
    try {
      await api.saveEntries({
        date,
        meal,
        items: [{ foodId: f.id, ...amount, logSource: 'search' }],
      });
      haptic.success();
      if (mode === 'tab') {
        searchNotice.set(t.savedIn(da.diary.meals[meal]));
        if (router.canGoBack()) router.back();
      } else {
        closeSheet();
      }
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  function pick(f: FoodDetail) {
    if (!amount) return;
    haptic.selection();
    completePick({ food: f, ...amount });
    closeSheet();
  }

  return (
    <>
      <Header title={pickMode ? t.pickTitle : t.title} />
      <Screen gap={SPACE.xxl}>
        {error ? <Alert>{error}</Alert> : null}
        {food ? (
          <>
            <Card gap={SPACE.l}>
              <View style={styles.head}>
                <View style={styles.flex}>
                  <T variant="heading" accessibilityRole="header">
                    {food.name}
                  </T>
                  <T variant="footnote" tone="muted">
                    {`${t.source[food.source]} · ${formatDa(food.per100g.kcal ?? 0, 0)} ${da.units.kcal} ${t.per100}`}
                  </T>
                </View>
                {sourcesOn ? <SourceInfo foodId={food.id} name={food.name} /> : null}
                <IconButton
                  icon="star"
                  label={fav ? t.removeFavorite : t.addFavorite}
                  selected={fav}
                  filled={fav}
                  variant="soft"
                  onPress={() => void toggleFavorite(food)}
                />
              </View>
              <AmountPicker
                key={food.id}
                per100g={food.per100g}
                portionUnits={food.portionUnits}
                onChange={setAmount}
              />
            </Card>
            {pickMode ? (
              <>
                <T variant="footnote" tone="muted" style={styles.inset}>
                  {t.pickHint}
                </T>
                <Button label={t.pick} icon="check" onPress={() => pick(food)} disabled={!amount} />
              </>
            ) : (
              <>
                <MealPicker value={meal} onChange={setMeal} label={t.meal} disabled={busy} />
                <Button
                  label={busy ? da.review.saving : t.save}
                  icon="check"
                  onPress={() => void save(food)}
                  disabled={!amount}
                  busy={busy}
                />
              </>
            )}
          </>
        ) : params.navn && !error ? (
          // The name at once (never a blank screen); the amount follows with the food's units.
          <Card gap={SPACE.l}>
            <T variant="heading" accessibilityRole="header">
              {params.navn}
            </T>
            <T variant="footnote" tone="muted">
              {da.aiLog.amount.loadingUnits}
            </T>
          </Card>
        ) : null}
      </Screen>
    </>
  );
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : da.common.genericError;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inset: { paddingHorizontal: SPACE.l },
  head: { flexDirection: 'row', gap: SPACE.m, alignItems: 'flex-start' },
});
