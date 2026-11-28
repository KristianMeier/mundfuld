import {
  type ActivitiesDay,
  type DiaryEntry,
  MEAL_ORDER,
  type Meal,
  hasBetaFeature,
} from '@mundfuld/shared';
import { type Href, Link, Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import {
  Directions,
  GestureDetector,
  useCompetingGestures,
  useFlingGesture,
} from 'react-native-gesture-handler';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { HouseholdSuggestions } from '@/components/beta/household-suggestions';
import { ShareMealSheet } from '@/components/beta/share-meal-sheet';
import { WhatsMissing } from '@/components/beta/whats-missing';
import { Icon, sf } from '@/components/icon';
import { CalendarSheet } from '@/components/calendar-sheet';
import { DemoRow } from '@/components/demo-row';
import { DiaryToast, useTransientNotice } from '@/components/diary-toast';
import { MealMenu, type MealMenuItem } from '@/components/meal-menu';
import { Plate } from '@/components/plate';
import { PlateDetailSheet } from '@/components/plate-detail-sheet';
import { Sheet } from '@/components/sheet';
import {
  Alert,
  Body,
  Button,
  EmptyState,
  Header,
  IconButton,
  ListGroup,
  ListRow,
  Loading,
  Screen,
  T,
  TextField,
} from '@/components/ui';
import { da } from '@/i18n/da';
import { showActions } from '@/lib/action-menu';
import { OfflineQueueSection } from '@/components/offline-queue-list';
import { pickActivityFile } from '@/lib/activity-file';
import { entryAmountText } from '@/lib/amount';
import { addDays, dateParam } from '@/lib/dates';
import { diaryDateStore, logParamsForDiary } from '@/lib/diary-date-store';
import { diaryEvents, undoDeleteInput } from '@/lib/diary-events';
import { useDiaryDay } from '@/lib/use-diary-day';
import { formatDa, formatDayDa, localDateString } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import { useLargeText } from '@/lib/use-large-text';
import { MIN_TOUCH, SPACE } from '@/theme/tokens';
import { font } from '@/theme/type';
import { useTheme } from '@/theme/use-theme';

const t = da.diaryNav;
const x = da.diaryExtra;

/** How long a just-saved row stays highlighted. */
const HIGHLIGHT_MS = 2400;

/**
 * The diary (SPEC.md F3, DESIGN-APP.md "I dag"): a large title with the day, the plate, and
 * the four meals as an inset-grouped list. Rows: tap = "Ret mængde" sheet, swipe = Slet /
 * Flyt, long press = the system context menu (iOS). A meal's "…" menu has "Samme som i går"
 * and "Gem som måltid" (a native pull-down menu). Swipe the plate sideways or use the calendar
 * sheet to change day; tap the plate for the details. Days come from a cache first and are
 * refreshed in the background (useDiaryDay) – no spinner after the first launch. A delete
 * offers "Fortryd" for a few seconds; rows saved elsewhere highlight briefly on return.
 * Nutrition always comes from the server (snapshots in diary_entries).
 */
export default function DiaryScreen() {
  const { api, user } = useSession();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ dato?: string }>();
  const today = localDateString();
  const [date, setDate] = useState(() => dateParam(params.dato, today));
  const { day, stale, loading, error, setError, load } = useDiaryDay(
    api,
    user?.id ?? null,
    date,
    today,
  );
  const { notice, show: showNotice, hide: hideNotice } = useTransientNotice();
  const setNotice = useCallback(
    (msg: string | null) => (msg ? showNotice(msg) : hideNotice()),
    [showNotice, hideNotice],
  );
  const [busy, setBusy] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [highlighted, setHighlighted] = useState<ReadonlySet<string>>(new Set());

  const [savingMeal, setSavingMeal] = useState<Meal | null>(null);
  const [mealName, setMealName] = useState('');
  const [mealNameError, setMealNameError] = useState<string | null>(null);

  // Ignore answers for a date the user has already navigated away from.
  const shownDate = useRef(date);
  shownDate.current = date;

  // The tab bar's "Log mad" logs to the day shown here.
  useEffect(() => {
    diaryDateStore.set(date, today);
  }, [date, today]);

  // A deep link or quick action with ?dato= jumps to that day.
  useEffect(() => {
    if (params.dato) setDate(dateParam(params.dato, localDateString()));
  }, [params.dato]);

  // Beta "garmin": the activity section and target + burned only appear when it is on.
  const [garmin, setGarmin] = useState(false);
  // Other beta features with diary UI (whatsMissing, household): read from the same profile.
  const [beta, setBeta] = useState<readonly string[]>([]);
  const [sharing, setSharing] = useState<Meal | null>(null);
  const [activities, setActivities] = useState<ActivitiesDay | null>(null);
  const [readingFile, setReadingFile] = useState(false);

  const loadActivities = useCallback(
    async (d: string) => {
      try {
        const profile = await api.getProfile();
        const on = hasBetaFeature(profile, 'garmin');
        if (d !== shownDate.current) return;
        setGarmin(on);
        setBeta(profile?.betaFeatures ?? []);
        const res = on ? await api.getActivities(d) : null;
        if (d === shownDate.current) setActivities(res);
      } catch {
        // Activities are a beta extra: the diary still works without them.
        if (d === shownDate.current) setActivities(null);
      }
    },
    [api],
  );

  // Reload whenever the screen comes into view (after logging, editing or searching, or
  // after switching a beta feature in Indstillinger) or the date changes. The last day stays
  // on screen while it reloads – never a blank page.
  useFocusEffect(
    useCallback(() => {
      void load(date);
      void loadActivities(date);
      // Hand-offs from the sheets: a delete in "Ret mængde" → "Fortryd"; new rows → highlight.
      const removed = diaryEvents.takeDeleted();
      if (removed) offerUndo(removed);
      const saved = diaryEvents.takeSaved();
      if (saved.size) setHighlighted(saved);
      // offerUndo only uses stable setters and the api.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, loadActivities, date]),
  );

  /**
   * Rows this screen saved itself ("Fortryd", "Samme som i går", suggestions): highlight them
   * now, so the ids are not left behind to light up on a later visit.
   */
  const highlightSaved = useCallback(() => {
    const saved = diaryEvents.takeSaved();
    if (saved.size) setHighlighted(saved);
  }, []);

  useEffect(() => {
    if (!highlighted.size) return;
    const h = setTimeout(() => setHighlighted(new Set()), HIGHLIGHT_MS);
    return () => clearTimeout(h);
  }, [highlighted]);

  const burned = garmin ? (activities?.burnedKcal ?? 0) : 0;

  /** "Tilføj fra .FIT-fil": parse on the phone, send only the summary, say where it landed. */
  async function addActivityFile() {
    setError(null);
    setNotice(null);
    setReadingFile(true);
    try {
      const parsed = await pickActivityFile();
      if (!parsed) return;
      const res = await api.addActivities(parsed);
      const dates = [...new Set(res.added.map((a) => a.date))];
      let msg: string;
      if (res.added.length === 0) msg = da.activity.duplicates(res.duplicates);
      else if (dates.length === 1 && dates[0] === date) msg = da.activity.added(res.added.length);
      else msg = da.activity.addedOn(res.added.length, dates.map((d) => formatDayDa(d)).join(', '));
      if (res.added.length > 0 && res.duplicates > 0) {
        msg += ` ${da.activity.duplicates(res.duplicates)}`;
      }
      setNotice(msg);
      await loadActivities(date);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setReadingFile(false);
    }
  }

  async function removeActivity(id: string) {
    haptic.warning();
    setBusy(true);
    setError(null);
    try {
      await api.deleteActivity(id);
      setNotice(da.activity.removed);
      await loadActivities(date);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  // Onboarding (F1): a user without a profile row is offered the optional targets once.
  const checkedProfile = useRef(false);
  useEffect(() => {
    if (checkedProfile.current) return;
    checkedProfile.current = true;
    api
      .getProfile()
      .then((p) => {
        if (p === null) router.push({ pathname: '/goals', params: { onboarding: '1' } });
      })
      .catch(() => undefined);
  }, [api]);

  function goTo(d: string) {
    if (d === date) return;
    haptic.selection();
    // The previous day stays (dimmed) until the new one is there – never a blank page.
    setActivities(null);
    setError(null);
    setDate(d);
  }

  // Swipe the plate sideways to change day (like turning a page): left = next, right = previous.
  const nextFling = useFlingGesture({
    direction: Directions.LEFT,
    runOnJS: true,
    onActivate: () => goTo(addDays(shownDate.current, 1)),
  });
  const prevFling = useFlingGesture({
    direction: Directions.RIGHT,
    runOnJS: true,
    onActivate: () => goTo(addDays(shownDate.current, -1)),
  });
  const dayFling = useCompetingGestures(nextFling, prevFling);

  function openCalendar() {
    setCalendarOpen(true);
  }

  const title =
    date === today
      ? da.diary.today
      : date === addDays(today, -1)
        ? t.yesterday
        : date === addDays(today, 1)
          ? t.tomorrow
          : capitalize(formatDayDa(date));
  /** Same params as the tab bar's "Log mad": the shown day, the clock's meal today. */
  function openLog() {
    haptic.light();
    router.push({ pathname: '/log', params: logParamsForDiary() });
  }

  async function copy(fromDate: string, toDate: string, meal: Meal) {
    setError(null);
    setNotice(null);
    try {
      const copied = await api.copyMeal({ fromDate, toDate, meal });
      // Nothing there is not an error – just say so.
      if (!copied.length) return setNotice(t.nothingToCopy);
      haptic.success();
      if (toDate === date) await load(date);
      else goTo(toDate);
      highlightSaved();
      setNotice(t.copied);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  /** "Fortryd" for a few seconds after a delete: the same food and amount again. */
  function offerUndo(e: DiaryEntry) {
    showNotice({
      message: x.deletedName(e.foodName),
      action: {
        label: x.undo,
        accessibilityLabel: x.undoLabel(e.foodName),
        onPress: () => void undoDelete(e),
      },
    });
  }

  async function undoDelete(e: DiaryEntry) {
    setError(null);
    try {
      await api.saveEntries(undoDeleteInput(e));
      haptic.success();
      showNotice(x.restored);
      if (e.date === shownDate.current) await load(e.date);
      highlightSaved();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  async function deleteEntry(e: DiaryEntry) {
    haptic.warning();
    setBusy(true);
    setError(null);
    try {
      await api.deleteEntry(e.id);
      offerUndo(e);
      await load(date);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function moveEntry(e: DiaryEntry, meal: Meal) {
    setBusy(true);
    setError(null);
    try {
      await api.patchEntry(e.id, { grams: e.grams, unit: e.unit, unitCount: e.unitCount, meal });
      haptic.success();
      setNotice(t.moved(da.diary.meals[meal]));
      await load(date);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  function chooseMove(e: DiaryEntry) {
    showActions(
      t.moveTo,
      MEAL_ORDER.filter((m) => m !== e.meal).map((m) => ({
        label: da.diary.meals[m],
        onPress: () => void moveEntry(e, m),
      })),
    );
  }

  async function favorite(e: DiaryEntry) {
    try {
      await api.setFavorite(e.foodId, true);
      haptic.success();
      setNotice(t.favorited);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  function openSaveMeal(meal: Meal) {
    setSavingMeal(meal);
    setMealName('');
    setMealNameError(null);
  }

  async function saveMeal() {
    if (!savingMeal) return;
    const name = mealName.trim();
    if (!name || name.length > 60) return setMealNameError(da.savedMeals.nameRequired);
    setBusy(true);
    setMealNameError(null);
    try {
      const saved = await api.createSavedMeal({ name, date, meal: savingMeal });
      haptic.success();
      setSavingMeal(null);
      setNotice(da.savedMeals.saved(saved.name));
    } catch (err) {
      setMealNameError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  function mealMenuItems(meal: Meal, hasEntries: boolean): MealMenuItem[] {
    const actions: (MealMenuItem | null)[] = [
      !hasEntries
        ? {
            label: t.copyFromYesterday,
            icon: 'arrow.uturn.backward',
            onPress: () => void copy(addDays(date, -1), date, meal),
          }
        : date !== today
          ? { label: t.copyToToday, icon: 'doc.on.doc', onPress: () => void copy(date, today, meal) }
          : null,
      hasEntries
        ? { label: da.savedMeals.saveAs, icon: 'bookmark', onPress: () => openSaveMeal(meal) }
        : null,
      hasEntries && beta.includes('household')
        ? { label: da.household.shareMeal, icon: 'person.2', onPress: () => setSharing(meal) }
        : null,
    ];
    return actions.filter((a): a is MealMenuItem => a !== null);
  }

  const isEmpty = day !== null && MEAL_ORDER.every((m) => day.meals[m].entries.length === 0);

  return (
    <>
      <Header title={title} large />
      {date !== today ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button accessibilityLabel={t.backToToday} onPress={() => goTo(today)}>
            <Stack.Toolbar.Label>{t.today}</Stack.Toolbar.Label>
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={sf('calendar')}
          accessibilityLabel={t.calendar}
          onPress={openCalendar}
        />
        <Stack.Toolbar.Button
          icon={sf('plus')}
          accessibilityLabel={da.diary.logFood}
          variant="prominent"
          tintColor={colors.accent}
          onPress={openLog}
        />
      </Stack.Toolbar>

      <Screen
        refreshing={loading && day !== null && !stale}
        onRefresh={() => void load(date)}
        gap={SPACE.xxl}
      >
        <DemoRow />
        <GestureDetector gesture={dayFling}>
          <View style={styles.top} collapsable={false}>
            <View style={styles.dayRow}>
              <IconButton
                icon="chevronLeft"
                label={t.prevDay}
                size={36}
                onPress={() => goTo(addDays(date, -1))}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t.calendar}: ${capitalize(formatDayDa(date))}`}
                accessibilityHint={t.swipeHint}
                onPress={openCalendar}
                style={({ pressed }) => [styles.dayLabel, pressed && styles.pressed]}
              >
                <T variant="smallStrong" tone="muted" testID="day-title" style={styles.center}>
                  {capitalize(formatDayDa(date))}
                </T>
              </Pressable>
              <IconButton
                icon="chevronRight"
                label={t.nextDay}
                size={36}
                onPress={() => goTo(addDays(date, 1))}
              />
            </View>
            {day ? (
              <View style={stale ? styles.stale : null} testID={stale ? 'stale-day' : undefined}>
                <Plate
                  day={day}
                  burned={stale ? 0 : burned}
                  onEditGoals={() => router.push('/goals')}
                  {...(stale ? {} : { onPress: () => setDetailOpen(true) })}
                />
              </View>
            ) : null}
          </View>
        </GestureDetector>
        {/* Only the very first launch without any cached day waits here. */}
        {!day && !error ? <Loading label={da.common.loading} /> : null}

        {error ? (
          <Alert
            actions={
              !day ? (
                <Button
                  label={da.common.retry}
                  icon="refresh"
                  variant="quiet"
                  onPress={() => void load(date)}
                />
              ) : undefined
            }
          >
            {error}
          </Alert>
        ) : null}
        {isEmpty && !stale ? (
          <EmptyState
            icon="micCircle"
            title={t.emptyTitle}
            text={da.diary.emptyDay}
            action={
              <Button
                label={da.diary.logFood}
                icon="mic"
                align="center"
                onPress={openLog}
                testID="empty-log"
              />
            }
          />
        ) : null}

        {day && beta.includes('household') ? (
          <HouseholdSuggestions
            reloadKey={day}
            onSaved={(msg) => {
              setNotice(msg);
              void load(date).then(highlightSaved);
            }}
            onNotice={setNotice}
          />
        ) : null}

        {day && beta.includes('whatsMissing') && day.targets.protein !== null ? (
          <WhatsMissing
            date={date}
            day={day}
            onAdded={(msg) => {
              setNotice(msg);
              void load(date).then(highlightSaved);
            }}
            onError={setError}
          />
        ) : null}
        {/* Beta "offline": logs made without net, waiting to be checked and saved. */}
        <OfflineQueueSection />

        {day && garmin ? (
          <ListGroup
            testID="activity"
            title={da.activity.title}
            right={
              burned > 0
                ? `${formatDa(burned, 0)} ${da.units.kcal} ${da.activity.burned}`
                : undefined
            }
            footer={
              (activities?.activities.length ?? 0) > 0
                ? da.activity.kcalNote
                : da.activity.uploadHint
            }
          >
            {(activities?.activities ?? []).map((a) => {
              const name = da.activity.sportName(a.sport);
              const sub = `${da.activity.duration(a.durationS)}${a.source === 'demo' ? ` · ${da.activity.demo}` : ''}`;
              return (
                <ListRow
                  key={a.id}
                  testID="activity-row"
                  icon="activity"
                  label={name}
                  sublabel={sub}
                  right={
                    <View style={styles.rowEnd}>
                      <T
                        variant={a.kcal !== null ? 'body' : 'footnote'}
                        tone={a.kcal !== null ? 'ink' : 'muted'}
                        style={styles.tabular}
                      >
                        {a.kcal !== null
                          ? `${formatDa(a.kcal, 0)} ${da.units.kcal}`
                          : da.activity.noKcal}
                      </T>
                      <IconButton
                        icon="trash"
                        label={da.activity.removeLabel(name)}
                        tone="muted"
                        size={36}
                        onPress={() => void removeActivity(a.id)}
                        disabled={busy}
                      />
                    </View>
                  }
                />
              );
            })}
            <ListRow
              label={readingFile ? da.activity.reading : da.activity.upload}
              accessibilityLabel={da.activity.upload}
              tinted
              disabled={readingFile}
              onPress={() => void addActivityFile()}
              testID="fit-upload"
            />
          </ListGroup>
        ) : null}

        {day
          ? MEAL_ORDER.map((meal) => {
              const m = day.meals[meal];
              const mealLabel = da.diary.meals[meal];
              const hasEntries = m.entries.length > 0;
              return (
                <View key={meal} style={stale ? styles.stale : null}>
                <ListGroup
                  title={
                    hasEntries
                      ? `${mealLabel} · ${formatDa(m.totals.kcal, 0)} ${da.units.kcal}`
                      : mealLabel
                  }
                  right={
                    stale ? undefined : (
                      <MealMenu
                        title={mealLabel}
                        label={t.mealMenu(mealLabel)}
                        items={mealMenuItems(meal, hasEntries)}
                      />
                    )
                  }
                >
                  {m.entries.map((e) => (
                    <EntryRow
                      key={e.id}
                      entry={e}
                      date={date}
                      onDelete={() => void deleteEntry(e)}
                      onMove={() => chooseMove(e)}
                      onMoveTo={(to) => void moveEntry(e, to)}
                      onFavorite={() => void favorite(e)}
                      highlighted={highlighted.has(e.id)}
                      disabled={stale}
                    />
                  ))}
                  {/* Search and add by hand – not the AI "Log mad". */}
                  <ListRow
                    label={x.searchAdd}
                    accessibilityLabel={x.searchAddTo(mealLabel)}
                    tinted
                    disabled={stale}
                    right={<Icon name="search" size={18} color={colors.accent} />}
                    onPress={() =>
                      router.push({ pathname: '/add', params: { dato: date, maaltid: meal } })
                    }
                  />
                </ListGroup>
                </View>
              );
            })
          : null}
      </Screen>

      <DiaryToast notice={notice} onHide={hideNotice} />

      <CalendarSheet
        open={calendarOpen}
        date={date}
        onPick={(d) => {
          setCalendarOpen(false);
          goTo(d);
        }}
        onClose={() => setCalendarOpen(false)}
      />
      <PlateDetailSheet
        open={detailOpen}
        day={stale ? null : day}
        burned={burned}
        onClose={() => setDetailOpen(false)}
        onEditGoals={() => router.push('/goals')}
      />

      <ShareMealSheet
        date={date}
        meal={sharing}
        onClose={() => setSharing(null)}
        onShared={(msg) => {
          setSharing(null);
          setNotice(msg);
        }}
      />

      <Sheet
        visible={savingMeal !== null}
        title={da.savedMeals.dialogTitle}
        onClose={() => setSavingMeal(null)}
      >
        <Body muted>{da.savedMeals.dialogText}</Body>
        <TextField
          label={da.savedMeals.nameLabel}
          placeholder={da.savedMeals.namePlaceholder}
          value={mealName}
          onChangeText={setMealName}
          maxLength={60}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => void saveMeal()}
          error={mealNameError}
        />
        <Button
          label={da.savedMeals.save}
          icon="bookmark"
          onPress={() => void saveMeal()}
          busy={busy}
        />
      </Sheet>
    </>
  );
}

/**
 * One diary row: name (2 lines), amount, kcal trailing. Tap = "Ret mængde" (a form sheet),
 * swipe left = Slet, swipe right = Flyt, long press = the system context menu with the same
 * actions.
 */
function EntryRow({
  entry: e,
  date,
  onDelete,
  onMove,
  onMoveTo,
  onFavorite,
  highlighted = false,
  disabled = false,
}: {
  entry: DiaryEntry;
  date: string;
  onDelete: () => void;
  onMove: () => void;
  onMoveTo: (meal: Meal) => void;
  onFavorite: () => void;
  /** Just saved from review/search/barcode: the row lights up briefly. */
  highlighted?: boolean;
  /** The day is stale (another day is loading): rows are shown but not usable. */
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  // Accessibility text sizes: the name gets the full width, amount and kcal go below it.
  const large = useLargeText();
  const href = { pathname: '/entry', params: { id: e.id, dato: date } } as Href;
  const amount = entryAmountText(e);
  const kcal = formatDa(e.nutrition.kcal, 0);
  // Fades from the soft accent back to the row colour.
  const glow = useRef(new Animated.Value(highlighted ? 1 : 0)).current;
  useEffect(() => {
    if (!highlighted) return;
    glow.setValue(1);
    Animated.timing(glow, { toValue: 0, duration: HIGHLIGHT_MS, useNativeDriver: true }).start();
  }, [highlighted, glow]);
  const row = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={x.entryLabel(e.foodName, amount, kcal)}
      accessibilityHint={x.entryHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      testID={highlighted ? 'entry-new' : undefined}
      accessibilityActions={[
        { name: 'delete', label: t.edit.delete },
        { name: 'move', label: t.moveTo },
      ]}
      onAccessibilityAction={(ev) => {
        if (ev.nativeEvent.actionName === 'delete') onDelete();
        if (ev.nativeEvent.actionName === 'move') onMove();
      }}
      onPress={() => router.push(href)}
      style={({ pressed }) => [
        styles.entry,
        { backgroundColor: pressed ? colors.surfaceSunken : colors.surfaceRaised },
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.accentSoft, opacity: glow }]}
      />
      {large ? (
        <View style={styles.flex} testID="entry-stacked">
          <T variant="body">{e.foodName}</T>
          <View style={styles.stackedMeta}>
            <T variant="footnote" tone="muted" style={styles.flex}>
              {amount}
            </T>
            <T variant="footnote" tone="muted" style={styles.tabular}>
              {`${kcal} ${da.units.kcal}`}
            </T>
          </View>
        </View>
      ) : (
        <>
          <View style={styles.flex}>
            <T variant="body" numberOfLines={2}>
              {e.foodName}
            </T>
            <T variant="footnote" tone="muted">
              {amount}
            </T>
          </View>
          <T variant="body" tone="muted" style={styles.tabular}>
            {`${kcal} ${da.units.kcal}`}
          </T>
        </>
      )}
    </Pressable>
  );

  const swipeable = (
    <ReanimatedSwipeable
      friction={1.6}
      overshootFriction={8}
      rightThreshold={48}
      leftThreshold={48}
      renderRightActions={(_p, _t, methods) => (
        <SwipeAction
          label={t.edit.delete}
          icon="trash"
          color={colors.danger}
          onPress={() => {
            methods.close();
            onDelete();
          }}
        />
      )}
      renderLeftActions={(_p, _t, methods) => (
        <SwipeAction
          label={t.move}
          icon="move"
          color={colors.accent}
          onPress={() => {
            methods.close();
            onMove();
          }}
        />
      )}
    >
      {row}
    </ReanimatedSwipeable>
  );

  if (Platform.OS === 'web' || disabled) return swipeable;
  return (
    <Link href={href} asChild>
      <Link.Trigger>{swipeable}</Link.Trigger>
      <Link.Menu>
        <Link.MenuAction
          title={t.editAmount}
          icon={sf('pencil')}
          onPress={() => router.push(href)}
        />
        <Link.Menu title={t.moveTo} icon={sf('move')}>
          {MEAL_ORDER.filter((m) => m !== e.meal).map((m) => (
            <Link.MenuAction key={m} title={da.diary.meals[m]} onPress={() => onMoveTo(m)} />
          ))}
        </Link.Menu>
        <Link.MenuAction title={t.addFavorite} icon={sf('star')} onPress={onFavorite} />
        <Link.MenuAction title={t.edit.delete} icon={sf('trash')} destructive onPress={onDelete} />
      </Link.Menu>
    </Link>
  );
}

function SwipeAction({
  label,
  icon,
  color,
  onPress,
}: {
  label: string;
  icon: 'trash' | 'move';
  color: string | import('react-native').ColorValue;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.swipeAction, { backgroundColor: color }]}
    >
      <Icon name={icon} size={20} color="#ffffff" />
      <T variant="footnote" style={styles.swipeLabel}>
        {label}
      </T>
    </Pressable>
  );
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : da.common.genericError;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  tabular: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.5 },
  top: { gap: SPACE.m },
  dayRow: { flexDirection: 'row', alignItems: 'center', marginTop: -SPACE.s },
  dayLabel: { flex: 1, minHeight: MIN_TOUCH, justifyContent: 'center' },
  stale: { opacity: 0.45 },
  rowEnd: { flexDirection: 'row', alignItems: 'center', gap: SPACE.xs },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    minHeight: 56,
    paddingVertical: 10,
    paddingHorizontal: SPACE.l,
  },
  swipeAction: {
    width: 84,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  swipeLabel: { color: '#ffffff', ...font(600) },
  stackedMeta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: SPACE.m },
});
