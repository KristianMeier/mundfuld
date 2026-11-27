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
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AmountPicker } from '@/components/amount-picker';
import { LinkButton } from '@/components/link-button';
import { MealChips } from '@/components/meal-chips';
import { Alert, Body, Button, Card, TextField } from '@/components/ui';
import { da } from '@/i18n/da';
import type { Amount } from '@/lib/amount';
import { dateParam } from '@/lib/dates';
import { formatDa, localDateString } from '@/lib/format';
import { cancelPick, completePick, isPicking } from '@/lib/pick-store';
import { useSession } from '@/lib/session';
import { MIN_TOUCH, RADIUS } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const SEARCH_DEBOUNCE_MS = 250;
const t = da.search;

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/**
 * Manual search (SPEC.md F6): live search in our own database (FCDB + cached OFF), saved
 * meals, favourites and recent foods when the field is empty (F8), then an amount and save
 * (logSource 'search'). Open Food Facts only on a button press. Pick mode (`?pick=1` with a
 * handler from startPick): "Vælg" hands the food back to the review instead of saving.
 */
export default function SearchScreen() {
  const { api } = useSession();
  const { colors } = useTheme();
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
    <SafeAreaView
      style={[styles.flex, { backgroundColor: colors.surface }]}
      edges={['top', 'bottom']}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <View style={styles.header}>
            <LinkButton
              label={`← ${t.back}`}
              onPress={() => (selected ? setSelected(null) : leave())}
            />
            <Text accessibilityRole="header" style={[styles.h1, { color: colors.ink }]}>
              {t.title}
            </Text>
          </View>

          {error ? <Alert>{error}</Alert> : null}

          {selected ? (
            <Card>
              <View style={styles.detailHead}>
                <View style={styles.flex}>
                  <Text accessibilityRole="header" style={[styles.foodName, { color: colors.ink }]}>
                    {selected.name}
                  </Text>
                  <Text style={{ color: colors.inkMuted }}>
                    {`${t.source[selected.source]} · ${formatDa(selected.per100g.kcal ?? 0, 0)} ${da.units.kcal} ${t.per100}`}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={isFav(selected.id) ? t.removeFavorite : t.addFavorite}
                  accessibilityState={{ selected: isFav(selected.id) }}
                  onPress={() => void toggleFavorite(selected)}
                  style={[styles.square, { borderColor: colors.line }]}
                >
                  <Text style={{ color: colors.accent, fontSize: 22 }}>
                    {isFav(selected.id) ? '★' : '☆'}
                  </Text>
                </Pressable>
              </View>
              <AmountPicker
                key={selected.id}
                per100g={selected.per100g}
                portionUnits={selected.portionUnits}
                onChange={setAmount}
              />
              {pickMode ? (
                <>
                  <Body muted>{t.pickHint}</Body>
                  <Button label={t.pick} onPress={() => pick(selected)} disabled={!amount} />
                </>
              ) : (
                <>
                  <MealChips value={meal} onChange={setMeal} label={t.meal} />
                  <Button
                    label={t.save}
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
                  {searching && results.length === 0 ? <Body muted>{t.searching}</Body> : null}
                  {results.length ? (
                    <FoodList items={results} onChoose={(i) => void choose(i)} />
                  ) : !searching ? (
                    <Body muted>{t.noResults}</Body>
                  ) : null}
                  {/* Open Food Facts only on a button press, never while typing (OFF rules, F6). */}
                  {offResults ? (
                    <View style={styles.section}>
                      <SectionTitle>{t.offResults}</SectionTitle>
                      {offResults.length ? (
                        <FoodList items={offResults} onChoose={(i) => void choose(i)} showBrand />
                      ) : (
                        <Body muted>{t.offNone}</Body>
                      )}
                      <Text style={{ color: colors.inkMuted, fontSize: 12 }}>
                        {t.offAttribution}
                      </Text>
                    </View>
                  ) : query.trim().length >= 2 && !searching ? (
                    <Button
                      label={offSearching ? t.offSearching : t.offSearch}
                      variant="secondary"
                      busy={offSearching}
                      onPress={() => void searchOff()}
                    />
                  ) : null}
                </>
              ) : listsLoading ? (
                <Body muted>{t.loadingLists}</Body>
              ) : (
                <>
                  {listsError ? (
                    <Button
                      label={da.common.retry}
                      variant="secondary"
                      onPress={() => void loadLists()}
                    />
                  ) : null}
                  {notice ? (
                    <Text style={{ color: colors.ink }} accessibilityLiveRegion="polite">
                      {notice}
                    </Text>
                  ) : null}
                  {!pickMode ? (
                    <View style={styles.section}>
                      <SectionTitle>{da.savedMeals.title}</SectionTitle>
                      {savedMeals.length ? (
                        <>
                          <MealChips value={meal} onChange={setMeal} label={t.meal} />
                          {savedMeals.map((m) => (
                            <Card key={m.id}>
                              <Text style={{ color: colors.ink, fontSize: 16, fontWeight: '600' }}>
                                {m.name}
                              </Text>
                              <Text style={{ color: colors.inkMuted, fontSize: 13 }}>
                                {`${da.savedMeals.items(m.items.length)} · ${formatDa(m.totals.kcal, 0)} ${da.units.kcal}`}
                              </Text>
                              <View style={styles.rowButtons}>
                                <View style={styles.flex}>
                                  <Button
                                    label={da.savedMeals.log(da.diary.meals[meal])}
                                    accessibilityLabel={da.savedMeals.logLabel(
                                      m.name,
                                      da.diary.meals[meal],
                                    )}
                                    disabled={busy}
                                    onPress={() => void logSavedMeal(m)}
                                  />
                                </View>
                                <Button
                                  label={da.savedMeals.delete}
                                  accessibilityLabel={da.savedMeals.deleteLabel(m.name)}
                                  variant="secondary"
                                  disabled={busy}
                                  onPress={() => void deleteSavedMeal(m)}
                                />
                              </View>
                            </Card>
                          ))}
                        </>
                      ) : (
                        <Body muted>{da.savedMeals.empty}</Body>
                      )}
                    </View>
                  ) : null}
                  {favorites.length ? (
                    <View style={styles.section}>
                      <SectionTitle>{t.favorites}</SectionTitle>
                      <FoodList items={favorites} onChoose={(i) => void choose(i)} star />
                    </View>
                  ) : null}
                  {recent.length ? (
                    <View style={styles.section}>
                      <SectionTitle>{t.recent}</SectionTitle>
                      <FoodList items={recent} onChoose={(i) => void choose(i)} />
                    </View>
                  ) : null}
                  {!favorites.length && !recent.length ? (
                    <>
                      <Body muted>{t.emptyHint}</Body>
                      <Body muted>{t.emptyListsHint}</Body>
                    </>
                  ) : !favorites.length ? (
                    <Body muted>{t.noFavorites}</Body>
                  ) : null}
                </>
              )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function SectionTitle({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.ink }]}>
      {children}
    </Text>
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
    <View
      style={[styles.list, { borderColor: colors.line, backgroundColor: colors.surfaceRaised }]}
    >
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
              pressed && { backgroundColor: colors.line },
            ]}
          >
            <View style={styles.flex}>
              <Text style={{ color: colors.ink, fontSize: 15 }}>
                {star ? `★ ${item.name}` : item.name}
              </Text>
              <Text style={{ color: colors.inkMuted, fontSize: 12 }}>{meta}</Text>
            </View>
            <View style={styles.kcal}>
              <Text style={{ color: colors.ink, fontSize: 14 }}>
                {item.per100g.kcal !== null
                  ? `${formatDa(item.per100g.kcal, 0)} ${da.units.kcal}`
                  : '–'}
              </Text>
              <Text style={{ color: colors.inkMuted, fontSize: 12 }}>{t.per100}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : da.common.genericError;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { padding: 20, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  h1: { fontSize: 22, fontWeight: '700' },
  detailHead: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  foodName: { fontSize: 18, fontWeight: '700' },
  square: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: { gap: 8 },
  sectionTitle: { fontSize: 14, fontWeight: '700' },
  list: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  kcal: { alignItems: 'flex-end' },
  rowButtons: { flexDirection: 'row', gap: 8, marginTop: 4 },
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
