import {
  type FoodDetail,
  type FoodSummary,
  type Meal,
  Meal as MealSchema,
  type SavedMeal,
  hasCompleteNutrition,
  mealForTime,
} from '@mundfuld/shared';
import { type Href, Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AmountPicker } from '@/components/amount-picker';
import { Icon, sf } from '@/components/icon';
import { PlaceRecent } from '@/components/place-recent';
import { SourceInfo } from '@/components/source-info';
import { useBetaFlags } from '@/lib/beta-flags';
import { MealChips } from '@/components/meal-chips';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Header,
  IconButton,
  ListGroup,
  ListRow,
  Loading,
  type Option,
  Screen,
  Segmented,
  T,
  TextField,
} from '@/components/ui';
import { da } from '@/i18n/da';
import type { Amount } from '@/lib/amount';
import { dateParam } from '@/lib/dates';
import { formatDa, localDateString } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { cancelPick, completePick, isPicking } from '@/lib/pick-store';
import { DIARY_HREF } from '@/lib/routes';
import { useSession } from '@/lib/session';
import { useBetaFeature } from '@/lib/use-beta';
import { SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const SEARCH_DEBOUNCE_MS = 250;
const t = da.search;

/** The empty-query view's scope control (DESIGN-APP.md "Søg"). */
type Scope = 'all' | 'favorites' | 'saved';
const SCOPES: Option<Scope>[] = [
  { value: 'all', label: t.scopeAll },
  { value: 'favorites', label: t.scopeFavorites },
  { value: 'saved', label: t.scopeSaved },
];
/** Pick mode hands back one food, so no saved meals there. */
const PICK_SCOPES = SCOPES.filter((s) => s.value !== 'saved');

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace(DIARY_HREF);
}

/**
 * Where the search is shown:
 * - `tab`: the "Søg" tab – saves to today's diary and stays on the tab.
 * - `add`: a sheet from a meal's "Tilføj" in the diary (`?dato=&maaltid=`) – saves and closes.
 * - `pick`: "Vælg vare" from the review (a handler from startPick) – hands the food back.
 */
export type SearchMode = 'tab' | 'add' | 'pick';

/** The native search field in the navigation bar; the web preview gets one in the page. */
const NATIVE_SEARCH = process.env.EXPO_OS !== 'web';

/**
 * Manual search (SPEC.md F6): live search in our own database (FCDB + cached OFF), saved
 * meals, favourites and recent foods when the field is empty (F8), then an amount and save
 * (logSource 'search'). Open Food Facts only on a button press.
 */
export function SearchScreen({ mode }: { mode: SearchMode }) {
  const { api } = useSession();
  const { colors } = useTheme();
  const sourcesOn = useBetaFlags().has('sources');
  const params = useLocalSearchParams<{ dato?: string; maaltid?: string }>();
  const date = mode === 'tab' ? localDateString() : dateParam(params.dato, localDateString());
  // Decided once: after a reload there is no handler, and the search saves as usual.
  const [pickMode] = useState(() => mode === 'pick' && isPicking());
  const [meal, setMeal] = useState<Meal>(() => {
    const m = MealSchema.safeParse(params.maaltid);
    return m.success && mode !== 'tab' ? m.data : mealForTime(new Date());
  });

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const [results, setResults] = useState<FoodSummary[]>([]);
  const [searching, setSearching] = useState(false);
  const [offResults, setOffResults] = useState<FoodSummary[] | null>(null);
  const [offSearching, setOffSearching] = useState(false);
  const [favorites, setFavorites] = useState<FoodSummary[]>([]);
  const [recent, setRecent] = useState<FoodSummary[]>([]);
  const [savedMeals, setSavedMeals] = useState<SavedMeal[]>([]);
  // Beta "recipes": "Tilføj opskrift" in the saved meals list.
  const recipesOn = useBetaFeature('recipes');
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
    setListsError(false);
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

  // The tab stays mounted: refresh favourites/recent whenever it comes back into view
  // (the old lists stay on screen meanwhile – never a blank page).
  useFocusEffect(
    useCallback(() => {
      void loadLists();
    }, [loadLists]),
  );

  // Leaving pick mode without choosing (swipe down / Annuller) drops the handler.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (pickMode) cancelPick();
    },
    [pickMode],
  );

  function onQuery(q: string) {
    setQuery(q);
    setOffResults(null);
    setNotice(null);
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
    setNotice(null);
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
      haptic.selection();
      setFavorites(await api.favorites());
    } catch (err) {
      setError(messageOf(err));
    }
  }

  /** After saving: a sheet closes; the tab goes back to its list and says where it went. */
  function done(message: string) {
    haptic.success();
    if (mode === 'tab') {
      setBusy(false);
      setSelected(null);
      setNotice(message);
      void loadLists();
    } else {
      leave();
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
      done(t.savedIn(da.diary.meals[meal]));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  function pick(f: FoodDetail) {
    if (!amount) return;
    haptic.selection();
    completePick({ food: f, ...amount });
    leave();
  }

  async function logSavedMeal(m: SavedMeal) {
    setBusy(true);
    setError(null);
    try {
      await api.logSavedMeal(m.id, date, meal);
      done(t.savedIn(da.diary.meals[meal]));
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
  const title =
    mode === 'tab'
      ? t.tabTitle
      : pickMode
        ? t.pickTitle
        : mode === 'add'
          ? t.addTitle(da.diary.meals[meal])
          : t.title;

  return (
    <>
      <Header title={title} large={mode === 'tab'} />
      {selected ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button
            icon={sf('chevronLeft')}
            accessibilityLabel={t.back}
            onPress={() => setSelected(null)}
          />
        </Stack.Toolbar>
      ) : mode !== 'tab' ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button accessibilityLabel={t.cancel} onPress={leave}>
            <Stack.Toolbar.Label>{t.cancel}</Stack.Toolbar.Label>
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
      {selected || pickMode ? null : (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon={sf('barcode')}
            accessibilityLabel={t.barcode}
            onPress={() =>
              router.push({ pathname: '/barcode', params: { dato: date, maaltid: meal } } as Href)
            }
          />
        </Stack.Toolbar>
      )}
      {NATIVE_SEARCH && !selected ? (
        <Stack.SearchBar
          placeholder={t.placeholder}
          onChangeText={(e) => onQuery(e.nativeEvent.text)}
          autoCapitalize="none"
          hideWhenScrolling={false}
          autoFocus={mode !== 'tab'}
          tintColor={colors.accent}
        />
      ) : null}
      <Screen gap={SPACE.xxl}>
        {error ? <Alert>{error}</Alert> : null}
        {notice ? (
          <Alert tone="success" testID="notice">
            {notice}
          </Alert>
        ) : null}

        {selected ? (
          <>
            <Card gap={SPACE.l}>
              <View style={styles.detailHead}>
                <View style={styles.flex}>
                  <T variant="heading" accessibilityRole="header">
                    {selected.name}
                  </T>
                  <T variant="footnote" tone="muted">
                    {`${t.source[selected.source]} · ${formatDa(selected.per100g.kcal ?? 0, 0)} ${da.units.kcal} ${t.per100}`}
                  </T>
                </View>
                {sourcesOn ? <SourceInfo foodId={selected.id} name={selected.name} /> : null}
                <IconButton
                  icon="star"
                  label={isFav(selected.id) ? t.removeFavorite : t.addFavorite}
                  selected={isFav(selected.id)}
                  filled={isFav(selected.id)}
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
            </Card>
            {pickMode ? (
              <>
                <T variant="footnote" tone="muted" style={styles.inset}>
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
          </>
        ) : (
          <>
            {NATIVE_SEARCH ? null : (
              <TextField
                label={t.label}
                hideLabel
                icon="search"
                placeholder={t.placeholder}
                value={query}
                onChangeText={onQuery}
                autoFocus={mode !== 'tab'}
                autoCorrect={false}
                returnKeyType="search"
                testID="search-input"
              />
            )}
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
                  offResults.length ? (
                    <FoodList
                      title={t.offResults}
                      footer={t.offAttribution}
                      items={offResults}
                      onChoose={(i) => void choose(i)}
                      showBrand
                    />
                  ) : (
                    <T variant="footnote" tone="muted" style={styles.inset}>
                      {`${t.offNone} ${t.offAttribution}`}
                    </T>
                  )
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
                <Segmented
                  options={pickMode ? PICK_SCOPES : SCOPES}
                  value={scope}
                  onChange={setScope}
                  label={t.scopeLabel}
                />
                {!pickMode && scope !== 'favorites' ? (
                  savedMeals.length ? (
                    <>
                      <MealChips value={meal} onChange={setMeal} label={t.meal} />
                      <ListGroup title={da.savedMeals.title}>
                        {savedMeals.map((m) => (
                          <ListRow
                            key={m.id}
                            icon="bookmark"
                            label={m.name}
                            sublabel={`${da.savedMeals.items(m.items.length)} · ${formatDa(m.totals.kcal, 0)} ${da.units.kcal}`}
                            right={
                              <View style={styles.rowActions}>
                                <IconButton
                                  icon="trash"
                                  label={da.savedMeals.deleteLabel(m.name)}
                                  tone="muted"
                                  size={36}
                                  disabled={busy}
                                  onPress={() => void deleteSavedMeal(m)}
                                />
                                <IconButton
                                  icon="plusCircle"
                                  label={da.savedMeals.logLabel(m.name, da.diary.meals[meal])}
                                  size={40}
                                  disabled={busy}
                                  onPress={() => void logSavedMeal(m)}
                                />
                              </View>
                            }
                          />
                        ))}
                        {recipesOn ? <AddRecipeRow /> : null}
                      </ListGroup>
                    </>
                  ) : (
                    <ListGroup title={da.savedMeals.title}>
                      <ListRow icon="bookmark" label={da.savedMeals.empty} />
                      {recipesOn ? <AddRecipeRow /> : null}
                    </ListGroup>
                  )
                ) : null}
                {scope !== 'saved' && favorites.length ? (
                  <FoodList
                    title={t.favorites}
                    items={favorites}
                    onChoose={(i) => void choose(i)}
                    star
                  />
                ) : null}
                {scope === 'all' ? (
                  <>
                    {/* Beta "canteen": the foods last logged at the chosen place. */}
                    <PlaceRecent onChoose={(i) => void choose(i)} />
                    {recent.length ? (
                      <FoodList title={t.recent} items={recent} onChoose={(i) => void choose(i)} />
                    ) : null}
                  </>
                ) : null}
                {scope === 'saved' ? null : scope === 'all' && !favorites.length && !recent.length ? (
                  <EmptyState icon="search" title={t.emptyHint} text={t.emptyListsHint} />
                ) : !favorites.length ? (
                  <T variant="footnote" tone="muted" style={styles.inset}>
                    {t.noFavorites}
                  </T>
                ) : null}
              </>
            )}
          </>
        )}
      </Screen>
    </>
  );
}

/** Beta "recipes": opens the recipe sheet (paste → review → "Gem som måltid"). */
function AddRecipeRow() {
  return (
    <ListRow
      label={da.recipes.entry}
      tinted
      onPress={() => router.push('/recipe' as Href)}
      testID="add-recipe"
    />
  );
}

/** Foods as an inset-grouped list: name (2 lines), source, kcal per 100 g trailing. */
function FoodList({
  items,
  onChoose,
  star,
  showBrand,
  title,
  footer,
}: {
  items: readonly FoodSummary[];
  onChoose: (item: FoodSummary) => void;
  star?: boolean;
  showBrand?: boolean;
  title?: string;
  footer?: string;
}) {
  const { colors } = useTheme();
  return (
    <ListGroup {...(title ? { title } : {})} {...(footer ? { footer } : {})}>
      {items.map((item) => {
        const complete = hasCompleteNutrition(item.per100g);
        const meta = [
          showBrand && item.brand ? item.brand : null,
          t.source[item.source],
          complete ? null : t.incomplete,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <ListRow
            key={item.id}
            label={item.name}
            sublabel={meta}
            accessibilityLabel={`${item.name}, ${formatDa(item.per100g.kcal ?? 0, 0)} ${da.units.kcal} ${t.per100}${complete ? '' : `, ${t.incomplete}`}`}
            onPress={() => onChoose(item)}
            chevron={false}
            right={
              <View style={styles.kcal}>
                {star ? <Icon name="star" size={13} color={colors.accent} filled /> : null}
                <View style={styles.kcalText}>
                  <T variant="body" style={styles.tabular}>
                    {item.per100g.kcal !== null ? formatDa(item.per100g.kcal, 0) : '–'}
                  </T>
                  <T variant="caption" tone="muted">
                    {`${da.units.kcal} ${t.per100}`}
                  </T>
                </View>
              </View>
            }
          />
        );
      })}
    </ListGroup>
  );
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : da.common.genericError;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inset: { paddingHorizontal: SPACE.l },
  tabular: { fontVariant: ['tabular-nums'] },
  detailHead: { flexDirection: 'row', gap: SPACE.m, alignItems: 'flex-start' },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  kcal: { flexDirection: 'row', alignItems: 'center', gap: SPACE.s },
  kcalText: { alignItems: 'flex-end' },
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
