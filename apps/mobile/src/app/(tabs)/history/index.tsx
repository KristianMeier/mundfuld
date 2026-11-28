import {
  type HistoryResponse,
  IsoDate,
  addIsoDays,
  historyAverages,
  mondayOf,
} from '@mundfuld/shared';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Directions,
  GestureDetector,
  useCompetingGestures,
  useFlingGesture,
} from 'react-native-gesture-handler';
import Svg, { Line } from 'react-native-svg';
import { DietGuidelinesCard } from '@/components/beta/diet-guidelines';
import { sf } from '@/components/icon';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Header,
  ListGroup,
  ListRow,
  Loading,
  Screen,
  T,
} from '@/components/ui';
import { da } from '@/i18n/da';
import { ApiError } from '@/lib/api';
import { formatDa, localDateString } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { DIARY_HREF } from '@/lib/routes';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const t = da.history;
const MONTHS = [
  'jan.',
  'feb.',
  'mar.',
  'apr.',
  'maj',
  'jun.',
  'jul.',
  'aug.',
  'sep.',
  'okt.',
  'nov.',
  'dec.',
];
const CHART_HEIGHT = 176;

/** "2026-11-24" → "24. nov." (no Intl, same in Hermes and Jest). */
function shortDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d ?? 1}. ${MONTHS[(m ?? 1) - 1] ?? ''}`;
}

/**
 * Week view (SPEC.md F10), Monday–Sunday: kcal per day as bars against the optional target
 * (dashed line), weekly averages over days with entries, and a visible table with the same
 * numbers. No "shame" colours: days over the target keep the accent colour and get a muted
 * "over målet" in the table. Param: ?uge=YYYY-MM-DD (any day in the week). Weeks change with
 * the chevrons in the navigation bar or a swipe on the chart; weeks are cached and the last
 * one stays on screen (dimmed) while the next loads – never a spinner page.
 */
export default function HistoryScreen() {
  const { colors } = useTheme();
  const { api } = useSession();
  const params = useLocalSearchParams<{ uge?: string }>();
  const thisMonday = mondayOf(localDateString());
  const [monday, setMonday] = useState(() => {
    const u = IsoDate.safeParse(params.uge);
    const m = u.success ? mondayOf(u.data) : thisMonday;
    return m > thisMonday ? thisMonday : m;
  });
  const sunday = addIsoDays(monday, 6);
  const isThisWeek = monday >= thisMonday;

  const cache = useRef(new Map<string, HistoryResponse>());
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = useRef(monday);
  shown.current = monday;

  const load = useCallback(
    async (from: string) => {
      setError(null);
      const cached = cache.current.get(from);
      if (cached) setData(cached);
      setStale(!cached);
      try {
        const res = await api.getHistory(from, addIsoDays(from, 6));
        cache.current.set(from, res);
        if (shown.current === from) {
          setData(res);
          setStale(false);
        }
      } catch (err) {
        if (shown.current === from) {
          setError(err instanceof ApiError ? err.message : da.common.genericError);
          setStale(false);
        }
      }
    },
    [api],
  );

  // Reload when the tab comes into view (after logging) and when the week changes.
  useFocusEffect(
    useCallback(() => {
      void load(monday);
    }, [load, monday]),
  );

  function go(m: string) {
    if (m > thisMonday || m === shown.current) return;
    haptic.selection();
    setMonday(m);
  }

  // Swipe the chart sideways: left = next week, right = previous week.
  const nextFling = useFlingGesture({
    direction: Directions.LEFT,
    runOnJS: true,
    onActivate: () => go(addIsoDays(shown.current, 7)),
  });
  const prevFling = useFlingGesture({
    direction: Directions.RIGHT,
    runOnJS: true,
    onActivate: () => go(addIsoDays(shown.current, -7)),
  });
  const weekFling = useCompetingGestures(nextFling, prevFling);

  const averages = useMemo(() => (data ? historyAverages(data.days) : null), [data]);
  const scaleMax = useMemo(() => {
    if (!data) return 1;
    const top = Math.max(data.targets.kcal ?? 0, ...data.days.map((d) => d.totals.kcal));
    return top > 0 ? top * 1.1 : 1;
  }, [data]);
  const pct = (kcal: number) => Math.min(100, (kcal / scaleMax) * 100);

  function toDiary() {
    router.navigate(DIARY_HREF);
  }

  const today = localDateString();
  const weekText = t.weekLabel(shortDate(monday), shortDate(sunday));

  return (
    <>
      <Header title={t.title} large />
      {!isThisWeek ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button accessibilityLabel={t.thisWeek} onPress={() => go(thisMonday)}>
            <Stack.Toolbar.Label>{t.thisWeekShort}</Stack.Toolbar.Label>
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={sf('chevronLeft')}
          accessibilityLabel={t.prevWeek}
          onPress={() => go(addIsoDays(monday, -7))}
        />
        <Stack.Toolbar.Button
          icon={sf('chevronRight')}
          accessibilityLabel={t.nextWeek}
          disabled={isThisWeek}
          onPress={() => go(addIsoDays(monday, 7))}
        />
      </Stack.Toolbar>
      <Screen gap={SPACE.xxl}>
        <T
          variant="smallStrong"
          tone="muted"
          style={[styles.tabular, styles.weekLabel]}
          testID="week-label"
        >
          {isThisWeek ? `${weekText} · ${t.currentWeek}` : weekText}
        </T>

        {error ? (
          <Alert
            actions={
              <Button
                label={da.common.retry}
                icon="refresh"
                variant="quiet"
                onPress={() => void load(monday)}
              />
            }
          >
            {error}
          </Alert>
        ) : null}

        {!data && !error ? <Loading label={da.common.loading} /> : null}

        {data ? (
          <View style={[styles.weeks, stale && styles.stale]}>
            <GestureDetector gesture={weekFling}>
              <View collapsable={false}>
                <Card gap={SPACE.l}>
                  <View style={styles.chartHead}>
                    <T variant="heading" accessibilityRole="header" style={styles.flex}>
                      {t.chartTitle}
                    </T>
                    {data.targets.kcal !== null ? (
                      <View style={styles.legend}>
                        <Svg width={18} height={2}>
                          <Line
                            x1={0}
                            y1={1}
                            x2={18}
                            y2={1}
                            stroke={colors.inkMuted}
                            strokeWidth={2}
                            strokeDasharray="4 3"
                          />
                        </Svg>
                        <T variant="footnote" tone="muted" testID="target-label">
                          {t.targetLine(formatDa(data.targets.kcal, 0))}
                        </T>
                      </View>
                    ) : null}
                  </View>
                  {/* Decorative: the table below carries the numbers for screen readers. */}
                  <View
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={{ height: CHART_HEIGHT }}
                  >
                    <View style={styles.bars}>
                      {data.days.map((d) => (
                        <View key={d.date} style={styles.barCol}>
                          {d.entryCount > 0 ? (
                            <View
                              testID="bar"
                              style={[
                                styles.bar,
                                {
                                  height: `${Math.max(2, pct(d.totals.kcal))}%`,
                                  backgroundColor: colors.accent,
                                  opacity: d.date === today || !isThisWeek ? 1 : 0.8,
                                },
                              ]}
                            />
                          ) : (
                            <View
                              testID="bar-empty"
                              style={[styles.barEmpty, { backgroundColor: colors.surfaceSunken }]}
                            />
                          )}
                        </View>
                      ))}
                    </View>
                    {data.targets.kcal !== null ? (
                      <View
                        testID="target-line"
                        pointerEvents="none"
                        style={[styles.targetLine, { bottom: `${pct(data.targets.kcal)}%` }]}
                      >
                        <Svg width="100%" height={2}>
                          <Line
                            x1="0"
                            y1="1"
                            x2="100%"
                            y2="1"
                            stroke={colors.inkMuted}
                            strokeWidth={2}
                            strokeDasharray="6 5"
                          />
                        </Svg>
                      </View>
                    ) : null}
                  </View>
                  <View
                    style={styles.labels}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  >
                    {data.days.map((d, i) => (
                      <View key={d.date} style={styles.labelCol}>
                        <T
                          variant="footnote"
                          tone={d.date === today ? 'accent' : 'ink'}
                          style={styles.bold}
                        >
                          {t.daysShort[i]}
                        </T>
                        <T variant="caption" tone="muted" style={styles.tabular}>
                          {d.entryCount > 0 ? formatDa(d.totals.kcal, 0) : '–'}
                        </T>
                      </View>
                    ))}
                  </View>
                </Card>
              </View>
            </GestureDetector>

            {averages ? (
              <ListGroup title={t.averageTitle} footer={t.averageBasis(averages.loggedDays)}>
                <ListRow
                  label={t.averageKcal}
                  right={
                    <T variant="title3" style={styles.tabular} testID="avg-kcal">
                      {formatDa(averages.kcal, 0)}
                    </T>
                  }
                />
                <ListRow
                  label={t.averageProtein}
                  right={
                    <T variant="title3" style={styles.tabular} testID="avg-protein">
                      {formatDa(averages.protein)}
                    </T>
                  }
                />
              </ListGroup>
            ) : (
              <EmptyState
                icon="history"
                title={t.emptyWeek}
                text={t.emptyWeekHint}
                action={
                  <Button
                    label={t.toDiary}
                    icon="diary"
                    variant="secondary"
                    align="center"
                    onPress={toDiary}
                  />
                }
              />
            )}

            <ListGroup title={t.tableCaption}>
              <View style={[styles.tr, styles.thead]}>
                <T variant="footnote" tone="muted" style={styles.dayCell}>
                  {t.colDay}
                </T>
                <T variant="footnote" tone="muted" style={[styles.numCellBox, styles.right]}>
                  {t.colKcal}
                </T>
                <T variant="footnote" tone="muted" style={[styles.numCell, styles.right]}>
                  {t.colProtein}
                </T>
              </View>
              {data.days.map((d, i) => {
                const over = data.targets.kcal !== null && d.totals.kcal > data.targets.kcal;
                return (
                  <View key={d.date} style={styles.tr} accessible testID={`row-${d.date}`}>
                    <View style={styles.dayCell}>
                      <T variant="body">{t.days[i]}</T>
                      <T variant="footnote" tone="muted">
                        {shortDate(d.date)}
                      </T>
                    </View>
                    {d.entryCount > 0 ? (
                      <>
                        <View style={styles.numCellBox}>
                          <T variant="body" style={styles.tabularRight}>
                            {formatDa(d.totals.kcal, 0)}
                          </T>
                          {over ? (
                            <T variant="footnote" tone="muted">
                              {t.overTarget}
                            </T>
                          ) : null}
                        </View>
                        <T variant="body" tone="muted" style={[styles.numCell, styles.tabular]}>
                          {formatDa(d.totals.protein)}
                        </T>
                      </>
                    ) : (
                      <T variant="footnote" tone="muted" style={styles.notLogged}>
                        {t.notLogged}
                      </T>
                    )}
                  </View>
                );
              })}
            </ListGroup>
            {/* Beta "dietGuidelines": renders nothing unless the switch is on. */}
            <DietGuidelinesCard monday={monday} />
          </View>
        ) : null}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  weekLabel: { paddingHorizontal: SPACE.l, marginTop: -SPACE.s },
  bold: { fontWeight: '600' },
  tabular: { fontVariant: ['tabular-nums'] },
  tabularRight: { fontVariant: ['tabular-nums'], textAlign: 'right' },
  weeks: { gap: SPACE.xxl },
  stale: { opacity: 0.5 },
  chartHead: { flexDirection: 'row', alignItems: 'center', gap: SPACE.m, flexWrap: 'wrap' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bars: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  barCol: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 6 },
  barEmpty: { width: '100%', height: 6, borderRadius: 3 },
  targetLine: { position: 'absolute', left: -4, right: -4, height: 2 },
  labels: { flexDirection: 'row', gap: 10, marginTop: -4 },
  labelCol: { flex: 1, alignItems: 'center' },
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACE.l,
    paddingVertical: SPACE.s,
    gap: SPACE.s,
    minHeight: 52,
  },
  thead: { minHeight: 36 },
  right: { textAlign: 'right' },
  dayCell: { flex: 1.4 },
  numCell: { flex: 1, textAlign: 'right' },
  numCellBox: { flex: 1.2, alignItems: 'flex-end' },
  notLogged: { flex: 2, textAlign: 'right' },
});
