import { type DiaryDay, MEAL_ORDER } from '@mundfuld/shared';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Alert, Body, Button, Card, Logo, Title } from '@/components/ui';
import { da } from '@/i18n/da';
import { formatDa, formatDayDa, localDateString } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme/use-theme';

/** Today's diary: totals against the optional target and the four meals (read-only in step 1). */
export default function DiaryScreen() {
  const { api, signOut } = useSession();
  const { colors } = useTheme();
  const [day, setDay] = useState<DiaryDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const date = localDateString();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setDay(await api.getDiary(date));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : da.common.genericError);
    } finally {
      setLoading(false);
    }
  }, [api, date]);

  // Reload whenever the screen comes into view (e.g. after saving on the log screen).
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const isEmpty = day !== null && MEAL_ORDER.every((m) => day.meals[m].entries.length === 0);
  const target = day?.targets.kcal ?? null;
  const eaten = day?.totals.kcal ?? 0;

  return (
    <SafeAreaView
      style={[styles.flex, { backgroundColor: colors.surface }]}
      edges={['top', 'bottom']}
    >
      <ScrollView
        contentContainerStyle={styles.page}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <View style={styles.header}>
          <Logo />
          <Button label={da.auth.logout} variant="secondary" onPress={() => void signOut()} />
        </View>
        <View>
          <Title>{da.diary.today}</Title>
          <Body muted>{formatDayDa(date)}</Body>
        </View>

        {error ? (
          <>
            <Alert>{error}</Alert>
            <Button label={da.common.retry} variant="secondary" onPress={load} />
          </>
        ) : null}

        {day ? (
          <Card>
            <Text style={[styles.big, { color: colors.ink }]} testID="kcal-total">
              {target !== null
                ? `${formatDa(Math.abs(target - eaten), 0)} ${eaten <= target ? da.diary.left : da.diary.over}`
                : `${formatDa(eaten, 0)} ${da.diary.eaten}`}
            </Text>
            {target !== null ? (
              <Body
                muted
              >{`${formatDa(eaten, 0)} ${da.diary.eaten} ${da.diary.ofTarget(formatDa(target, 0))}`}</Body>
            ) : null}
            <View style={styles.macros}>
              <Macro label={da.diary.protein} grams={day.totals.protein} />
              <Macro label={da.diary.carbs} grams={day.totals.carbs} />
              <Macro label={da.diary.fat} grams={day.totals.fat} />
            </View>
          </Card>
        ) : null}

        <Button label={da.diary.logFood} onPress={() => router.push('/log')} />

        {isEmpty ? <Body muted>{da.diary.emptyDay}</Body> : null}

        {day && !isEmpty
          ? MEAL_ORDER.map((meal) => {
              const m = day.meals[meal];
              return (
                <Card key={meal}>
                  <View style={styles.row}>
                    <Text
                      style={[styles.mealTitle, { color: colors.ink }]}
                      accessibilityRole="header"
                    >
                      {da.diary.meals[meal]}
                    </Text>
                    <Text style={{ color: colors.inkMuted }}>
                      {`${formatDa(m.totals.kcal, 0)} ${da.units.kcal}`}
                    </Text>
                  </View>
                  {m.entries.length === 0 ? (
                    <Body muted>{da.diary.emptyMeal}</Body>
                  ) : (
                    m.entries.map((e) => (
                      <View key={e.id} style={styles.row}>
                        <Text style={[styles.entry, { color: colors.ink }]}>
                          {`${e.foodName} · ${formatDa(e.grams)} ${da.units.g}`}
                        </Text>
                        <Text style={{ color: colors.inkMuted }}>
                          {`${formatDa(e.nutrition.kcal, 0)} ${da.units.kcal}`}
                        </Text>
                      </View>
                    ))
                  )}
                </Card>
              );
            })
          : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Macro({ label, grams }: { label: string; grams: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.macro}>
      <Text style={{ color: colors.inkMuted, fontSize: 13 }}>{label}</Text>
      <Text style={{ color: colors.ink, fontSize: 16, fontWeight: '600' }}>
        {`${formatDa(grams)} ${da.units.g}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { padding: 20, gap: 16, maxWidth: 520, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  big: { fontSize: 28, fontWeight: '700' },
  macros: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  macro: { gap: 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  mealTitle: { fontSize: 18, fontWeight: '700' },
  entry: { flex: 1, fontSize: 15 },
});
