import {
  type DiaryDay,
  type DiaryEntry,
  type FoodDetail,
  MEAL_ORDER,
  type Meal,
  mealForTime,
} from '@mundfuld/shared';
import { type Href, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AmountPicker } from '@/components/amount-picker';
import { LinkButton } from '@/components/link-button';
import { MealChips } from '@/components/meal-chips';
import { Sheet } from '@/components/sheet';
import { Alert, Body, Button, Card, Logo, TextField } from '@/components/ui';
import { da } from '@/i18n/da';
import { type Amount, entryAmountText } from '@/lib/amount';
import { addDays, dateParam } from '@/lib/dates';
import { formatDa, formatDayDa, localDateString } from '@/lib/format';
import { useSession } from '@/lib/session';
import { MIN_TOUCH, RADIUS } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const t = da.diaryNav;

/**
 * The diary (SPEC.md F3): one day with date navigation, totals against the optional targets,
 * the four meals; tap an entry to change amount/meal or delete it; copy a meal; "Gem som
 * måltid". Nutrition always comes from the server (snapshots in diary_entries).
 */
export default function DiaryScreen() {
  const { api, signOut } = useSession();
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

  // Reload whenever the screen comes into view (after logging or searching) or the date changes.
  useFocusEffect(
    useCallback(() => {
      void load(date);
    }, [load, date]),
  );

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
    <SafeAreaView
      style={[styles.flex, { backgroundColor: colors.surface }]}
      edges={['top', 'bottom']}
    >
      <ScrollView
        contentContainerStyle={styles.page}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load(date)} />}
      >
        <View style={styles.header}>
          <Logo />
          <View style={styles.nav}>
            <LinkButton label={t.history} onPress={() => router.push('/history' as Href)} />
            <LinkButton label={t.settings} onPress={() => router.push('/settings' as Href)} />
          </View>
        </View>

        <View style={styles.dateRow}>
          <SquareButton label="‹" a11y={t.prevDay} onPress={() => goTo(addDays(date, -1))} />
          <View style={styles.dateTitle}>
            <Text
              accessibilityRole="header"
              style={[styles.h1, { color: colors.ink }]}
              testID="day-title"
            >
              {title}
            </Text>
            {date !== today ? (
              <LinkButton
                label={t.today}
                accessibilityLabel={t.backToToday}
                onPress={() => goTo(today)}
              />
            ) : (
              <Body muted>{formatDayDa(date)}</Body>
            )}
          </View>
          <SquareButton label="›" a11y={t.nextDay} onPress={() => goTo(addDays(date, 1))} />
        </View>

        <View style={styles.actions}>
          <View style={styles.flex}>
            <Button
              label={da.diary.logFood}
              onPress={() => router.push({ pathname: '/log', params: dayParams })}
            />
          </View>
          <Button
            label={t.barcode}
            accessibilityLabel={t.barcodeLabel}
            variant="secondary"
            onPress={() => router.push({ pathname: '/barcode', params: dayParams } as Href)}
          />
          <Button
            label={t.search}
            accessibilityLabel={t.searchLabel}
            variant="secondary"
            onPress={() => router.push({ pathname: '/search', params: dayParams })}
          />
        </View>

        {error ? (
          <>
            <Alert>{error}</Alert>
            {!day ? (
              <Button label={da.common.retry} variant="secondary" onPress={() => load(date)} />
            ) : null}
          </>
        ) : null}
        {notice ? (
          <Card>
            <Text style={{ color: colors.ink }} accessibilityLiveRegion="polite" testID="notice">
              {notice}
            </Text>
          </Card>
        ) : null}

        {day ? <Summary day={day} /> : null}

        {isEmpty ? <Body muted>{da.diary.emptyDay}</Body> : null}

        {day
          ? MEAL_ORDER.map((meal) => {
              const m = day.meals[meal];
              const mealLabel = da.diary.meals[meal];
              return (
                <Card key={meal}>
                  <View style={styles.row}>
                    <Text
                      style={[styles.mealTitle, { color: colors.ink }]}
                      accessibilityRole="header"
                    >
                      {mealLabel}
                    </Text>
                    <Text style={{ color: colors.inkMuted }}>
                      {`${formatDa(m.totals.kcal, 0)} ${da.units.kcal}`}
                    </Text>
                  </View>
                  {m.entries.length === 0 ? (
                    <Body muted>{da.diary.emptyMeal}</Body>
                  ) : (
                    m.entries.map((e) => (
                      <Pressable
                        key={e.id}
                        accessibilityRole="button"
                        accessibilityLabel={t.editLabel(e.foodName, entryAmountText(e))}
                        onPress={() => void openEdit(e)}
                        style={({ pressed }) => [
                          styles.entry,
                          pressed && { backgroundColor: colors.line },
                        ]}
                      >
                        <View style={styles.flex}>
                          <Text style={{ color: colors.ink, fontSize: 15 }}>{e.foodName}</Text>
                          <Text style={{ color: colors.inkMuted, fontSize: 13 }}>
                            {entryAmountText(e)}
                          </Text>
                        </View>
                        <Text style={{ color: colors.ink, fontWeight: '600' }}>
                          {`${formatDa(e.nutrition.kcal, 0)} ${da.units.kcal}`}
                        </Text>
                      </Pressable>
                    ))
                  )}
                  <View style={styles.links}>
                    <LinkButton
                      label={`+ ${t.add}`}
                      accessibilityLabel={t.addTo(mealLabel)}
                      onPress={() =>
                        router.push({ pathname: '/search', params: { dato: date, maaltid: meal } })
                      }
                    />
                    {m.entries.length === 0 ? (
                      <LinkButton
                        label={t.copyFromYesterday}
                        onPress={() => void copy(addDays(date, -1), date, meal)}
                      />
                    ) : date !== today ? (
                      <LinkButton
                        label={t.copyToToday}
                        onPress={() => void copy(date, today, meal)}
                      />
                    ) : null}
                    {m.entries.length > 0 ? (
                      <LinkButton
                        label={da.savedMeals.saveAs}
                        accessibilityLabel={da.savedMeals.saveAsLabel(mealLabel)}
                        onPress={() => openSaveMeal(meal)}
                      />
                    ) : null}
                  </View>
                </Card>
              );
            })
          : null}

        {/* Log out stays here until the settings screen (M11 step 4) is merged. */}
        <Button label={da.auth.logout} variant="secondary" onPress={() => void signOut()} />
      </ScrollView>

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
          <Body muted>{da.common.loading}</Body>
        )}
        <MealChips value={editMeal} onChange={setEditMeal} label={t.edit.meal} />
        <Button
          label={t.edit.save}
          onPress={() => void saveEdit()}
          disabled={!editAmount}
          busy={busy}
        />
        <View style={styles.sheetRow}>
          <View style={styles.flex}>
            <Button
              label={t.edit.delete}
              variant="secondary"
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
        <Button label={da.savedMeals.save} onPress={() => void saveMeal()} busy={busy} />
        <Button
          label={da.savedMeals.cancel}
          variant="secondary"
          onPress={() => setSavingMeal(null)}
        />
      </Sheet>
    </SafeAreaView>
  );
}

function Summary({ day }: { day: DiaryDay }) {
  const { colors } = useTheme();
  const target = day.targets.kcal;
  const eaten = day.totals.kcal;
  const proteinTarget = day.targets.protein;
  return (
    <Card>
      <Text style={[styles.big, { color: colors.ink }]} testID="kcal-total">
        {target !== null
          ? `${formatDa(Math.abs(target - eaten), 0)} ${eaten <= target ? da.diary.left : da.diary.over}`
          : `${formatDa(eaten, 0)} ${da.diary.eaten}`}
      </Text>
      {target !== null ? (
        <>
          <Body
            muted
          >{`${formatDa(eaten, 0)} ${da.diary.eaten} · ${da.diary.ofTarget(formatDa(target, 0))}`}</Body>
          <Bar value={eaten} target={target} />
        </>
      ) : null}
      <View style={styles.macros}>
        <Macro
          label={da.diary.protein}
          value={`${formatDa(day.totals.protein)}${proteinTarget !== null ? ` / ${formatDa(proteinTarget, 0)}` : ''} ${da.units.g}`}
        />
        <Macro label={da.diary.carbs} value={`${formatDa(day.totals.carbs)} ${da.units.g}`} />
        <Macro label={da.diary.fat} value={`${formatDa(day.totals.fat)} ${da.units.g}`} />
      </View>
      <LinkButton
        label={t.goals}
        accessibilityLabel={t.goalsLabel}
        onPress={() => router.push('/goals')}
      />
    </Card>
  );
}

/** Progress towards the target; decorative (the numbers are in the text). No "shame" colours. */
function Bar({ value, target }: { value: number; target: number }) {
  const { colors } = useTheme();
  const pct = target > 0 ? Math.min(100, (value / target) * 100) : 0;
  return (
    <View
      style={[styles.bar, { backgroundColor: colors.line }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: colors.accent }]} />
    </View>
  );
}

function Macro({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.macro}>
      <Text style={{ color: colors.inkMuted, fontSize: 13 }}>{label}</Text>
      <Text style={{ color: colors.ink, fontSize: 16, fontWeight: '600' }}>{value}</Text>
    </View>
  );
}

function SquareButton({
  label,
  a11y,
  onPress,
}: {
  label: string;
  a11y: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={({ pressed }) => [
        styles.square,
        { borderColor: colors.line, backgroundColor: colors.surfaceRaised },
        pressed && { opacity: 0.85 },
      ]}
    >
      <Text style={{ color: colors.ink, fontSize: 24, fontWeight: '600' }}>{label}</Text>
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
  page: { padding: 20, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  nav: { flexDirection: 'row', gap: 16 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dateTitle: { flex: 1, alignItems: 'center' },
  h1: { fontSize: 24, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8 },
  big: { fontSize: 28, fontWeight: '700' },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 4 },
  barFill: { height: '100%', borderRadius: 4 },
  macros: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  macro: { gap: 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  mealTitle: { fontSize: 18, fontWeight: '700' },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: MIN_TOUCH,
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: RADIUS,
  },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  square: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetRow: { flexDirection: 'row', gap: 8 },
});
