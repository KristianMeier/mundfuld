import {
  type FoodDetail,
  type FoodSummary,
  type Meal,
  Meal as MealSchema,
  type SavedMeal,
  hasCompleteNutrition,
  mealForTime,
} from '@mundfuld/shared';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { DIARY_HREF } from '@/lib/routes';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Pressable, StyleSheet, Text, View } from 'react-native';
import { AmountPicker } from '@/components/amount-picker';
import { Icon } from '@/components/icon';
import { MealChips } from '@/components/meal-chips';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Header,
  IconButton,
  IconWell,
  Loading,
  Screen,
  SectionHeading,
  T,
  TextField,
} from '@/components/ui';
import { da } from '@/i18n/da';
import type { Amount } from '@/lib/amount';
import { dateParam } from '@/lib/dates';
import { formatDa, localDateString } from '@/lib/format';
import { cancelPick, completePick, isPicking } from '@/lib/pick-store';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const SEARCH_DEBOUNCE_MS = 250;
const t = da.search;

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace(DIARY_HREF);
}

/**
 * Manual search (SPEC.md F6): live search in our own database (FCDB + cached OFF), saved
 * meals, favourites and recent foods when the field is empty (F8), then an amount and save
 * (logSource 'search'). Open Food Facts only on a button press. Pick mode (`?pick=1` with a
 * handler from startPick): "Vælg" hands the food back to the review instead of saving.
 */
export default function SearchScreen() {
  const { api } = useSession();
  const params = useLocalSearchParams<{ dato?: string; maaltid?: string; pick?: string }>();
  const date = dateParam(params.dato, localDateString());
  // Decided once: after a reload there is no handler, and the search saves as usual.
  const [pickMode] = useState(() => params.pick === '1' && isPicking());
  const [meal, setMeal] = useState<Meal>(() => {
    const m = MealSchema.safeParse(params.maaltid);
    return m.success ? m.data : mealForTime(new Date());
  });

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoodSummary[]>([]);
  const [searching, setSearching] = useState(false);
  const [offResults, setOffResults] = useState<FoodSummary[] | null>(null);
  const [offSearching, setOffSearching] = useState(false);
  const [favorites, setFavorites] = useState<FoodSummary[]>([]);
  const [recent, setRecent] = useState<FoodSummary[]>([]);
  const [savedMeals, setSavedMeals] = useState<SavedMeal[]>([]);
  const [listsLoading, setListsLoading] = useState(true);
  const [listsError, setListsError] = useState(false);
  const [selected, setSelected] = useState<FoodDetail | null>(null);
  const [amount, setAmount] = useState<Amount | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const requestId = useRef(0);
  const latestQuery = useRef('');

  const loadLists = useCallback(async () => {
    setListsLoading(true);
    setListsError(false);
    setError(null);
    try {
      const [fav, rec, saved] = await Promise.all([
        api.favorites(),
        api.recentFoods(),
        pickMode ? Promise.resolve([]) : api.savedMeals(),
      ]);
      setFavorites(fav);
      setRecent(rec);
      setSavedMeals(saved);
    } catch (err) {
      setError(messageOf(err));
      setListsError(true);
    } finally {
      setListsLoading(false);
    }
  }, [api, pickMode]);

  useEffect(() => {
    void loadLists();
  }, [loadLists]);

  // Leaving pick mode without choosing (back button) drops the handler.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (pickMode) cancelPick();
    },
    [pickMode],
  );

  // Android back button: from the food detail go back to the list, not out of the screen.
  useFocusEffect(
    useCallback(() => {
      if (!selected) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        setSelected(null);
        return true;
      });
      return () => sub.remove();
    }, [selected]),
  );

  function onQuery(q: string) {
    setQuery(q);
    setOffResults(null);
    clearTimeout(timer.current);
    const trimmed = q.trim();
    latestQuery.current = trimmed;
    if (!trimmed) {
      requestId.current++;
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(() => void runSearch(trimmed), SEARCH_DEBOUNCE_MS);
  }

  async function runSearch(q: string) {
    const id = ++requestId.current;
    try {
      const items = await api.searchFoods(q);
      if (id === requestId.current) {
        setResults(items);
        setError(null);
      }
    } catch (err) {
      if (id === requestId.current) setError(messageOf(err));
    } finally {
      if (id === requestId.current) setSearching(false);
    }
  }

  /** "Søg også i Open Food Facts": one request per press; the server caches the hits. */
  async function searchOff() {
    const q = query.trim();
    if (q.length < 2 || offSearching) return;
    setOffSearching(true);
    setError(null);
    try {
      const items = await api.searchOff(q);
      if (latestQuery.current === q) setOffResults(items);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setOffSearching(false);
    }
  }

  async function choose(item: FoodSummary) {
    setError(null);
    if (!hasCompleteNutrition(item.per100g)) return setError(t.incompleteError);
    try {
      setAmount(null);
      setSelected(await api.foodDetail(item.id));
    } catch (err) {
      setError(messageOf(err));
    }
  }

  const isFav = (id: string) => favorites.some((f) => f.id === id);

  async function toggleFavorite(f: FoodDetail) {
    try {
      await api.setFavorite(f.id, !isFav(f.id));
      setFavorites(await api.favorites());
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
      leave();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  function pick(f: FoodDetail) {
    if (!amount) return;
    completePick({ food: f, ...amount });
    leave();
  }

  async function logSavedMeal(m: SavedMeal) {
    setBusy(true);
    setError(null);
    try {
      await api.logSavedMeal(m.id, date, meal);
      leave();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  async function deleteSavedMeal(m: SavedMeal) {
    setBusy(true);
    setError(null);
    try {
      await api.deleteSavedMeal(m.id);
      setSavedMeals((list) => list.filter((x) => x.id !== m.id));
      setNotice(da.savedMeals.deleted);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  const hasQuery = query.trim().length > 0;

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.flex}>
      <Screen gap={SPACE.xl}>
        <Header
          title={t.title}
          onBack={() => (selected ? setSelected(null) : leave())}
          backLabel={t.back}
        />

        {error ? <Alert>{error}</Alert> : null}

        {selected ? (
          <Card gap={SPACE.l}>
            <View style={styles.detailHead}>
              <View style={styles.flex}>
                <T variant="heading" accessibilityRole="header">
                  {selected.name}
                </T>
                <T variant="small" tone="muted">
                  {`${t.source[selected.source]} · ${formatDa(selected.per100g.kcal ?? 0, 0)} ${da.units.kcal} ${t.per100}`}
                </T>
              </View>
              <IconButton
                icon="star"
                label={isFav(selected.id) ? t.removeFavorite : t.addFavorite}
                selected={isFav(selected.id)}
                filled={isFav(selected.id)}
                tone="accent"
                variant="soft"
                onPress={() => void toggleFavorite(selected)}
              />
            </View>
            <AmountPicker
              key={selected.id}
              per100g={selected.per100g}
              portionUnits={selected.portionUnits}
              onChange={setAmount}
            />
            {pickMode ? (
              <>
                <T variant="small" tone="muted">
                  {t.pickHint}
                </T>
                <Button
                  label={t.pick}
                  icon="check"
                  onPress={() => pick(selected)}
                  disabled={!amount}
                />
              </>
            ) : (
              <>
                <MealChips value={meal} onChange={setMeal} label={t.meal} />
                <Button
                  label={t.save}
                  icon="check"
                  onPress={() => void save(selected)}
                  disabled={!amount}
                  busy={busy}
                />
              </>
            )}
          </Card>
        ) : (
          <>
            <TextField
              label={t.label}
              hideLabel
              icon="search"
              placeholder={t.placeholder}
              value={query}
              onChangeText={onQuery}
              autoFocus
              autoCorrect={false}
              returnKeyType="search"
              testID="search-input"
            />
            <Text style={styles.srOnly} accessibilityLiveRegion="polite">
              {searching ? t.searching : hasQuery ? t.results(results.length) : ''}
            </Text>

            {hasQuery ? (
              <>
                {searching && results.length === 0 ? <Loading label={t.searching} /> : null}
                {results.length ? (
                  <FoodList items={results} onChoose={(i) => void choose(i)} />
                ) : !searching ? (
                  <EmptyState icon="search" text={t.noResults} />
                ) : null}
                {/* Open Food Facts only on a button press, never while typing (OFF rules, F6). */}
                {offResults ? (
                  <View style={styles.section}>
                    <SectionHeading title={t.offResults} />
                    {offResults.length ? (
                      <FoodList items={offResults} onChoose={(i) => void choose(i)} showBrand />
                    ) : (
                      <T variant="small" tone="muted">
                        {t.offNone}
                      </T>
                    )}
                    <T variant="caption" tone="muted">
                      {t.offAttribution}
                    </T>
                  </View>
                ) : query.trim().length >= 2 && !searching ? (
                  <Button
                    label={offSearching ? t.offSearching : t.offSearch}
                    icon="externalLink"
                    variant="secondary"
                    busy={offSearching}
                    onPress={() => void searchOff()}
                  />
                ) : null}
              </>
            ) : listsLoading ? (
              <Loading label={t.loadingLists} />
            ) : (
              <>
                {listsError ? (
                  <Button
                    label={da.common.retry}
                    icon="refresh"
                    variant="secondary"
                    onPress={() => void loadLists()}
                  />
                ) : null}
                {notice ? <Alert tone="success">{notice}</Alert> : null}
                {!pickMode ? (
                  <View style={styles.section}>
                    <SectionHeading title={da.savedMeals.title} />
                    {savedMeals.length ? (
                      <>
                        <MealChips value={meal} onChange={setMeal} label={t.meal} />
                        {savedMeals.map((m) => (
                          <Card key={m.id} gap={SPACE.m}>
                            <View style={styles.savedHead}>
                              <IconWell icon="bookmark" size={36} />
                              <View style={styles.flex}>
                                <T variant="bodyStrong">{m.name}</T>
                                <T variant="caption" tone="muted" style={styles.tabular}>
                                  {`${da.savedMeals.items(m.items.length)} · ${formatDa(m.totals.kcal, 0)} ${da.units.kcal}`}
                                </T>
                              </View>
                              <IconButton
                                icon="trash"
                                label={da.savedMeals.deleteLabel(m.name)}
                                tone="muted"
                                disabled={busy}
                                onPress={() => void deleteSavedMeal(m)}
                              />
                            </View>
                            <Button
                              label={da.savedMeals.log(da.diary.meals[meal])}
                              accessibilityLabel={da.savedMeals.logLabel(
                                m.name,
                                da.diary.meals[meal],
                              )}
                              icon="plus"
                              compact
                              disabled={busy}
                              onPress={() => void logSavedMeal(m)}
                            />
                          </Card>
                        ))}
                      </>
                    ) : (
                      <Card style={styles.savedEmpty}>
                        <IconWell icon="bookmark" size={36} tone="muted" />
                        <T variant="small" tone="muted" style={styles.flex}>
                          {da.savedMeals.empty}
                        </T>
                      </Card>
                    )}
                  </View>
                ) : null}
                {favorites.length ? (
                  <View style={styles.section}>
                    <SectionHeading title={t.favorites} />
                    <FoodList items={favorites} onChoose={(i) => void choose(i)} star />
                  </View>
                ) : null}
                {recent.length ? (
                  <View style={styles.section}>
                    <SectionHeading title={t.recent} />
                    <FoodList items={recent} onChoose={(i) => void choose(i)} />
                  </View>
                ) : null}
                {!favorites.length && !recent.length ? (
                  <EmptyState icon="search" title={t.emptyHint} text={t.emptyListsHint} />
                ) : !favorites.length ? (
                  <T variant="small" tone="muted">
                    {t.noFavorites}
                  </T>
                ) : null}
              </>
            )}
          </>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}

function FoodList({
  items,
  onChoose,
  star,
  showBrand,
}: {
  items: readonly FoodSummary[];
  onChoose: (item: FoodSummary) => void;
  star?: boolean;
  showBrand?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Card padded={false}>
      {items.map((item, i) => {
        const complete = hasCompleteNutrition(item.per100g);
        const meta = [
          showBrand && item.brand ? item.brand : null,
          t.source[item.source],
          complete ? null : t.incomplete,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={`${item.name}, ${formatDa(item.per100g.kcal ?? 0, 0)} ${da.units.kcal} ${t.per100}${complete ? '' : `, ${t.incomplete}`}`}
            onPress={() => onChoose(item)}
            style={({ pressed }) => [
              styles.item,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
              pressed && { backgroundColor: colors.surfaceSunken },
            ]}
          >
            {star ? <Icon name="star" size={18} color={colors.accent} filled /> : null}
            <View style={styles.flex}>
              <T variant="bodyStrong" numberOfLines={2}>
                {item.name}
              </T>
              <T variant="caption" tone="muted">
                {meta}
              </T>
            </View>
            <View style={styles.kcal}>
              <T variant="smallStrong" style={styles.tabular}>
                {item.per100g.kcal !== null
                  ? `${formatDa(item.per100g.kcal, 0)} ${da.units.kcal}`
                  : '–'}
              </T>
              <T variant="caption" tone="muted">
                {t.per100}
              </T>
            </View>
          </Pressable>
        );
      })}
    </Card>
  );
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : da.common.genericError;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  detailHead: { flexDirection: 'row', gap: SPACE.m, alignItems: 'flex-start' },
  section: { gap: SPACE.s },
  savedEmpty: { flexDirection: 'row', alignItems: 'center', gap: SPACE.m },
  savedHead: { flexDirection: 'row', alignItems: 'center', gap: SPACE.m },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    minHeight: 60,
    paddingHorizontal: SPACE.l,
    paddingVertical: SPACE.m,
  },
  kcal: { alignItems: 'flex-end' },
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
