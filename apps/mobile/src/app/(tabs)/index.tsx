import {
  type ActivitiesDay,
  type DiaryDay,
  type DiaryEntry,
  type FoodDetail,
  MEAL_ORDER,
  type Meal,
  hasBetaFeature,
  mealForTime,
} from '@mundfuld/shared';
import { type Href, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AmountPicker } from '@/components/amount-picker';
import { Icon, type IconName } from '@/components/icon';
import { MealChips } from '@/components/meal-chips';
import { Plate } from '@/components/plate';
import { Sheet } from '@/components/sheet';
import {
  Alert,
  Body,
  Button,
  Card,
  Header,
  IconButton,
  Loading,
  Screen,
  SectionHeading,
  T,
  TextField,
} from '@/components/ui';
import { da } from '@/i18n/da';
import { pickActivityFile } from '@/lib/activity-file';
import { type Amount, entryAmountText } from '@/lib/amount';
import { addDays, dateParam } from '@/lib/dates';
import { formatDa, formatDayDa, localDateString } from '@/lib/format';
import { useSession } from '@/lib/session';
import { MIN_TOUCH, RADIUS, SPACE } from '@/theme/tokens';
import { TEXT, font } from '@/theme/type';
import { useTheme } from '@/theme/use-theme';

const t = da.diaryNav;

/**
 * The diary (SPEC.md F3): one day with date navigation, totals against the optional targets,
 * the four meals; tap an entry to change amount/meal or delete it; copy a meal; "Gem som
 * måltid". Nutrition always comes from the server (snapshots in diary_entries).
 */
export default function DiaryScreen() {
  const { api } = useSession();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ dato?: string }>();
  const today = localDateString();
  const [date, setDate] = useState(() => dateParam(params.dato, today));
  const [day, setDay] = useState<DiaryDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const [editing, setEditing] = useState<DiaryEntry | null>(null);
  const [editFood, setEditFood] = useState<FoodDetail | null>(null);
  const [editAmount, setEditAmount] = useState<Amount | null>(null);
  const [editMeal, setEditMeal] = useState<Meal>('breakfast');

  const [savingMeal, setSavingMeal] = useState<Meal | null>(null);
  const [mealName, setMealName] = useState('');
  const [mealNameError, setMealNameError] = useState<string | null>(null);

  // Ignore answers for a date the user has already navigated away from.
  const shownDate = useRef(date);
  shownDate.current = date;

  const load = useCallback(
    async (d: string) => {
      setLoading(true);
      try {
        const res = await api.getDiary(d);
        if (d === shownDate.current) {
          setDay(res);
          setError(null);
        }
      } catch (err) {
        if (d === shownDate.current) setError(messageOf(err));
      } finally {
        setLoading(false);
      }
    },
    [api],
  );

  // Beta "garmin": the activity section and target + burned only appear when it is on.
  const [garmin, setGarmin] = useState(false);
  const [activities, setActivities] = useState<ActivitiesDay | null>(null);
  const [readingFile, setReadingFile] = useState(false);

  const loadActivities = useCallback(
    async (d: string) => {
      try {
        const profile = await api.getProfile();
        const on = hasBetaFeature(profile, 'garmin');
        if (d !== shownDate.current) return;
        setGarmin(on);
        const res = on ? await api.getActivities(d) : null;
        if (d === shownDate.current) setActivities(res);
      } catch {
        // Activities are a beta extra: the diary still works without them.
        if (d === shownDate.current) setActivities(null);
      }
    },
    [api],
  );

  // Reload whenever the screen comes into view (after logging or searching, or after switching
  // a beta feature in Indstillinger) or the date changes.
  useFocusEffect(
    useCallback(() => {
      void load(date);
      void loadActivities(date);
    }, [load, loadActivities, date]),
  );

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
    setDay(null);
    setActivities(null);
    setNotice(null);
    setError(null);
    setDate(d);
  }

  const title =
    date === today
      ? da.diary.today
      : date === addDays(today, -1)
        ? t.yesterday
        : date === addDays(today, 1)
          ? t.tomorrow
          : capitalize(formatDayDa(date));
  const defaultMeal: Meal = date === today ? mealForTime(new Date()) : 'dinner';
  const dayParams = { dato: date, maaltid: defaultMeal };

  async function copy(fromDate: string, toDate: string, meal: Meal) {
    setError(null);
    setNotice(null);
    try {
      const copied = await api.copyMeal({ fromDate, toDate, meal });
      if (!copied.length) return setError(t.nothingToCopy);
      if (toDate === date) await load(date);
      else goTo(toDate);
      setNotice(t.copied);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  async function openEdit(e: DiaryEntry) {
    setEditing(e);
    setEditMeal(e.meal);
    setEditFood(null);
    setEditAmount(null);
    try {
      setEditFood(await api.foodDetail(e.foodId));
    } catch (err) {
      setEditing(null);
      setError(messageOf(err));
    }
  }

  async function saveEdit() {
    if (!editing || !editAmount) return;
    setBusy(true);
    try {
      await api.patchEntry(editing.id, { ...editAmount, meal: editMeal });
      setEditing(null);
      setNotice(t.edit.saved);
      await load(date);
    } catch (err) {
      setError(messageOf(err));
      setEditing(null);
    } finally {
      setBusy(false);
    }
  }

  async function deleteEntry() {
    if (!editing) return;
    setBusy(true);
    try {
      await api.deleteEntry(editing.id);
      setEditing(null);
      setNotice(t.edit.deleted);
      await load(date);
    } catch (err) {
      setError(messageOf(err));
      setEditing(null);
    } finally {
      setBusy(false);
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
      setSavingMeal(null);
      setNotice(da.savedMeals.saved(saved.name));
    } catch (err) {
      setMealNameError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  const isEmpty = day !== null && MEAL_ORDER.every((m) => day.meals[m].entries.length === 0);

  return (
    <Screen inTabs refreshing={loading} onRefresh={() => void load(date)} gap={SPACE.xl}>
      <Header
        title={title}
        titleTestID="day-title"
        subtitle={
          date !== today ? (
            <View style={styles.subRow}>
              <T variant="small" tone="muted">
                {capitalize(formatDayDa(date))}
              </T>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.backToToday}
                onPress={() => goTo(today)}
                hitSlop={12}
                style={({ pressed }) => [
                  styles.todayPill,
                  { backgroundColor: colors.accentSoft },
                  pressed && styles.pressed,
                ]}
              >
                <T variant="caption" tone="accent" style={styles.bold}>
                  {t.today}
                </T>
              </Pressable>
            </View>
          ) : (
            capitalize(formatDayDa(date))
          )
        }
        right={
          <View style={styles.dayNav}>
            <IconButton
              icon="chevronLeft"
              label={t.prevDay}
              variant="raised"
              onPress={() => goTo(addDays(date, -1))}
            />
            <IconButton
              icon="chevronRight"
              label={t.nextDay}
              variant="raised"
              onPress={() => goTo(addDays(date, 1))}
            />
          </View>
        }
      />

      {day ? <Plate day={day} burned={burned} onEditGoals={() => router.push('/goals')} /> : null}
      {!day && !error ? <Loading label={da.common.loading} /> : null}

      <View style={styles.actions}>
        <QuickAction
          icon="plus"
          label={da.diary.logFood}
          primary
          onPress={() => router.push({ pathname: '/log', params: dayParams })}
        />
        <QuickAction
          icon="barcode"
          label={t.barcode}
          a11y={t.barcodeLabel}
          onPress={() => router.push({ pathname: '/barcode', params: dayParams } as Href)}
        />
        <QuickAction
          icon="search"
          label={t.search}
          a11y={t.searchLabel}
          onPress={() => router.push({ pathname: '/search', params: dayParams })}
        />
      </View>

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
      {notice ? (
        <Alert tone="success" testID="notice">
          {notice}
        </Alert>
      ) : null}

      {isEmpty ? (
        <T variant="small" tone="muted" style={styles.emptyDay}>
          {da.diary.emptyDay}
        </T>
      ) : null}

      {day && garmin ? (
        <View style={styles.meal} testID="activity">
          <SectionHeading
            title={da.activity.title}
            right={
              burned > 0
                ? `${formatDa(burned, 0)} ${da.units.kcal} ${da.activity.burned}`
                : undefined
            }
          />
          <Card padded={false}>
            {(activities?.activities ?? []).map((a, i) => {
              const name = da.activity.sportName(a.sport);
              const sub = `${da.activity.duration(a.durationS)}${a.source === 'demo' ? ` · ${da.activity.demo}` : ''}`;
              return (
                <View
                  key={a.id}
                  testID="activity-row"
                  style={[styles.entry, i > 0 && [styles.border, { borderTopColor: colors.line }]]}
                >
                  <View style={styles.flex}>
                    <T variant="bodyStrong">{name}</T>
                    <T variant="caption" tone="muted">
                      {sub}
                    </T>
                  </View>
                  <T
                    variant={a.kcal !== null ? 'smallStrong' : 'caption'}
                    tone={a.kcal !== null ? undefined : 'muted'}
                    style={styles.tabular}
                  >
                    {a.kcal !== null
                      ? `${formatDa(a.kcal, 0)} ${da.units.kcal}`
                      : da.activity.noKcal}
                  </T>
                  <IconButton
                    icon="trash"
                    label={da.activity.removeLabel(name)}
                    onPress={() => void removeActivity(a.id)}
                    disabled={busy}
                  />
                </View>
              );
            })}
            <View
              style={[
                styles.mealFooter,
                (activities?.activities.length ?? 0) > 0 && [
                  styles.border,
                  { borderTopColor: colors.line },
                ],
              ]}
            >
              <Button
                label={readingFile ? da.activity.reading : da.activity.upload}
                icon="upload"
                variant="quiet"
                busy={readingFile}
                onPress={() => void addActivityFile()}
                testID="fit-upload"
              />
            </View>
          </Card>
          <T variant="caption" tone="muted" style={styles.activityNote}>
            {(activities?.activities.length ?? 0) > 0
              ? da.activity.kcalNote
              : da.activity.uploadHint}
          </T>
        </View>
      ) : null}

      {day
        ? MEAL_ORDER.map((meal) => {
            const m = day.meals[meal];
            const mealLabel = da.diary.meals[meal];
            const hasEntries = m.entries.length > 0;
            return (
              <View key={meal} style={styles.meal}>
                <SectionHeading
                  title={mealLabel}
                  right={hasEntries ? `${formatDa(m.totals.kcal, 0)} ${da.units.kcal}` : undefined}
                />
                <Card padded={false}>
                  {m.entries.map((e, i) => (
                    <Pressable
                      key={e.id}
                      accessibilityRole="button"
                      accessibilityLabel={t.editLabel(e.foodName, entryAmountText(e))}
                      onPress={() => void openEdit(e)}
                      style={({ pressed }) => [
                        styles.entry,
                        i > 0 && [styles.border, { borderTopColor: colors.line }],
                        pressed && { backgroundColor: colors.surfaceSunken },
                      ]}
                    >
                      <View style={styles.flex}>
                        <T variant="bodyStrong" numberOfLines={2}>
                          {e.foodName}
                        </T>
                        <T variant="caption" tone="muted">
                          {entryAmountText(e)}
                        </T>
                      </View>
                      <T variant="smallStrong" style={styles.tabular}>
                        {`${formatDa(e.nutrition.kcal, 0)} ${da.units.kcal}`}
                      </T>
                    </Pressable>
                  ))}
                  <View
                    style={[
                      styles.mealFooter,
                      hasEntries && [styles.border, { borderTopColor: colors.line }],
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t.addTo(mealLabel)}
                      onPress={() =>
                        router.push({ pathname: '/search', params: { dato: date, maaltid: meal } })
                      }
                      style={({ pressed }) => [styles.add, pressed && { opacity: 0.7 }]}
                    >
                      <Icon name="plus" size={20} color={colors.accent} strokeWidth={2.25} />
                      <T variant="bodyStrong" tone="accent">
                        {t.add}
                      </T>
                    </Pressable>
                    {!hasEntries ? (
                      <Button
                        label={t.copyFromYesterday}
                        icon="copy"
                        variant="quiet"
                        onPress={() => void copy(addDays(date, -1), date, meal)}
                      />
                    ) : date !== today ? (
                      <Button
                        label={t.copyToToday}
                        icon="copy"
                        variant="quiet"
                        onPress={() => void copy(date, today, meal)}
                      />
                    ) : null}
                    {hasEntries ? (
                      <IconButton
                        icon="bookmark"
                        label={da.savedMeals.saveAsLabel(mealLabel)}
                        tone="accent"
                        onPress={() => openSaveMeal(meal)}
                      />
                    ) : null}
                  </View>
                </Card>
              </View>
            );
          })
        : null}

      <Sheet
        visible={editing !== null}
        title={editing?.foodName ?? ''}
        onClose={() => setEditing(null)}
      >
        {editing && editFood ? (
          <AmountPicker
            key={editing.id}
            per100g={editFood.per100g}
            portionUnits={editFood.portionUnits}
            initial={{ grams: editing.grams, unit: editing.unit, unitCount: editing.unitCount }}
            onChange={setEditAmount}
          />
        ) : (
          <Loading label={da.common.loading} />
        )}
        <MealChips value={editMeal} onChange={setEditMeal} label={t.edit.meal} />
        <Button
          label={t.edit.save}
          icon="check"
          onPress={() => void saveEdit()}
          disabled={!editAmount}
          busy={busy}
        />
        <View style={styles.sheetRow}>
          <View style={styles.flex}>
            <Button
              label={t.edit.delete}
              icon="trash"
              variant="danger"
              onPress={() => void deleteEntry()}
              disabled={busy}
            />
          </View>
          <View style={styles.flex}>
            <Button label={t.edit.cancel} variant="secondary" onPress={() => setEditing(null)} />
          </View>
        </View>
      </Sheet>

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
        <Button
          label={da.savedMeals.cancel}
          variant="secondary"
          onPress={() => setSavingMeal(null)}
        />
      </Sheet>
    </Screen>
  );
}

function QuickAction({
  icon,
  label,
  a11y,
  primary,
  onPress,
}: {
  icon: IconName;
  label: string;
  a11y?: string;
  primary?: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.quick,
        primary
          ? { backgroundColor: colors.accent, borderColor: colors.accent }
          : { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
        pressed && styles.pressed,
      ]}
    >
      <Icon name={icon} size={24} color={primary ? colors.accentInk : colors.accent} />
      <Text
        style={[TEXT.smallStrong, { color: primary ? colors.accentInk : colors.ink }]}
        numberOfLines={1}
      >
        {label}
      </Text>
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
  bold: font(700),
  tabular: { fontVariant: ['tabular-nums'] },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.s, minHeight: 20 },
  todayPill: { borderRadius: RADIUS.pill, paddingHorizontal: 10, paddingVertical: 2 },
  dayNav: { flexDirection: 'row', gap: SPACE.s },
  actions: { flexDirection: 'row', gap: SPACE.m },
  quick: {
    flex: 1,
    minHeight: 76,
    borderWidth: 1,
    borderRadius: RADIUS.control,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  emptyDay: { textAlign: 'center', paddingHorizontal: SPACE.l },
  meal: { gap: SPACE.s },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    minHeight: 60,
    paddingVertical: SPACE.m,
    paddingHorizontal: SPACE.l,
  },
  border: { borderTopWidth: StyleSheet.hairlineWidth },
  mealFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: SPACE.s,
    paddingLeft: SPACE.m,
    paddingRight: SPACE.s,
    minHeight: 52,
  },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 4,
    flex: 1,
  },
  sheetRow: { flexDirection: 'row', gap: SPACE.s },
  activityNote: { paddingHorizontal: SPACE.xs },
});
