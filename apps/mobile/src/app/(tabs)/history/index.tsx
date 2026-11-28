import { type HistoryResponse, IsoDate, historyAverages } from '@mundfuld/shared';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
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
  type Option,
  Screen,
  Segmented,
  T,
} from '@/components/ui';
import { da } from '@/i18n/da';
import { ApiError } from '@/lib/api';
import { formatDa, localDateString } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { type HistoryRange, historyCache, key } from '@/lib/history-cache';
import {
  isoWeek,
  periodEnd,
  periodStart,
  placeholderHistory,
  stepPeriod,
  weeksOf,
} from '@/lib/history-period';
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
/** Above this Dynamic Type scale (the accessibility sizes) the kcal under the bars are hidden. */
const AX_FONT_SCALE = 1.6;
const RANGES: Option<HistoryRange>[] = [
  { value: 'week', label: t.week },
  { value: 'month', label: t.month },
];

/** "2026-11-24" → "24. nov." (no Intl, same in Hermes and Jest). */
function shortDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d ?? 1}. ${MONTHS[(m ?? 1) - 1] ?? ''}`;
}

/** "2026-11-01" → "November 2026". */
function monthName(from: string): string {
  const [y, m] = from.split('-').map(Number);
  return `${t.months[(m ?? 1) - 1] ?? ''} ${y ?? ''}`;
}

/** Monday = 0 … Sunday = 6. */
function weekdayIndex(iso: string): number {
  return (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/**
 * Historik (SPEC.md F10, DESIGN-APP.md "Historik"): a native segmented control "Uge · Måned".
 * Uge = Monday–Sunday, Måned = the calendar month; kcal per day as bars against the optional
 * target (dashed line), averages over days with entries, and a visible table with the same
 * numbers (per day for a week, per week for a month). No "shame" colours: days over the
 * target keep the accent colour and get a muted "over målet". Params: ?uge= / ?maaned= (any
 * day in the period). Periods change with the chevrons or a swipe on the chart. The last
 * loaded periods are remembered on the phone per user (lib/history-cache.ts), so the tab opens
 * with numbers at once; an unknown period shows its empty days dimmed – never a spinner.
 */
export default function HistoryScreen() {
  const { user } = useSession();
  // The tabs only exist with a signed-in user; keyed so another user never sees this one's cache.
  if (!user) return <Header title={t.title} large />;
  return <HistoryView key={user.id} userId={user.id} />;
}

function HistoryView({ userId }: { userId: string }) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const { api } = useSession();
  const params = useLocalSearchParams<{ uge?: string; maaned?: string }>();
  const today = localDateString();

  const stored = useRef(historyCache.read(userId));
  const [range, setRange] = useState<HistoryRange>(() => {
    if (IsoDate.safeParse(params.maaned).success) return 'month';
    if (IsoDate.safeParse(params.uge).success) return 'week';
    return stored.current?.range ?? 'week';
  });
  const current = periodStart(range, today);
  const [from, setFrom] = useState(() => {
    const p = IsoDate.safeParse(range === 'month' ? params.maaned : params.uge);
    const start = p.success ? periodStart(range, p.data) : current;
    return start > current ? current : start;
  });
  const to = periodEnd(range, from);
  const isCurrent = from >= current;

  const cache = useRef(
    new Map<string, HistoryResponse>(Object.entries(stored.current?.periods ?? {})),
  );
  const cached = cache.current.get(key(range, from));
  const [fresh, setFresh] = useState<{ k: string; data: HistoryResponse } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = useRef(key(range, from));
  shown.current = key(range, from);

  // Fresh answer for this period > remembered answer > its empty days (dimmed).
  const freshHere = fresh?.k === key(range, from) ? fresh.data : null;
  const lastTargets = fresh?.data.targets ?? [...cache.current.values()].pop()?.targets ?? null;
  const data = freshHere ?? cached ?? placeholderHistory(range, from, lastTargets);
  const known = !!(freshHere ?? cached);
  const stale = !freshHere;

  const load = useCallback(
    async (r: HistoryRange, start: string) => {
      const k = key(r, start);
      setError(null);
      try {
        const res = await api.getHistory(start, periodEnd(r, start));
        cache.current.set(k, res);
        historyCache.save(userId, r, start, res);
        if (shown.current === k) setFresh({ k, data: res });
      } catch (err) {
        if (shown.current === k) {
          setError(err instanceof ApiError ? err.message : da.common.genericError);
        }
      }
    },
    [api, userId],
  );

  // Reload when the tab comes into view (after logging) and when the period changes.
  useFocusEffect(
    useCallback(() => {
      void load(range, from);
    }, [load, range, from]),
  );

  function go(start: string) {
    if (start > current || key(range, start) === shown.current) return;
    haptic.selection();
    setFrom(start);
  }

  function switchRange(r: HistoryRange) {
    if (r === range) return;
    // Keep roughly the same place: the week/month that contains the shown period's start.
    const start = periodStart(r, r === 'week' && isCurrent ? today : from);
    const limit = periodStart(r, today);
    setRange(r);
    setFrom(start > limit ? limit : start);
    historyCache.setRange(userId, r);
  }

  // Swipe the chart sideways: left = next period, right = previous period.
  const nextFling = useFlingGesture({
    direction: Directions.LEFT,
    runOnJS: true,
    onActivate: () => go(stepPeriod(range, from, 1)),
  });
  const prevFling = useFlingGesture({
    direction: Directions.RIGHT,
    runOnJS: true,
    onActivate: () => go(stepPeriod(range, from, -1)),
  });
  const fling = useCompetingGestures(nextFling, prevFling);

  const averages = useMemo(() => historyAverages(data.days), [data]);
  const scaleMax = useMemo(() => {
    const top = Math.max(data.targets.kcal ?? 0, ...data.days.map((d) => d.totals.kcal));
    return top > 0 ? top * 1.1 : 1;
  }, [data]);
  const pct = (kcal: number) => Math.min(100, (kcal / scaleMax) * 100);
  const large = fontScale >= AX_FONT_SCALE;
  const month = range === 'month';

  const periodText = month
    ? monthName(from)
    : t.weekLabel(shortDate(from), shortDate(to)) + ` · ${t.weekNumber(isoWeek(from))}`;
  const currentText = month ? t.currentMonth : t.currentWeek;

  return (
    <>
      <Header title={t.title} large />
      {!isCurrent ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button
            accessibilityLabel={month ? t.thisMonth : t.thisWeek}
            onPress={() => go(current)}
          >
            <Stack.Toolbar.Label>{month ? t.thisMonthShort : t.thisWeekShort}</Stack.Toolbar.Label>
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={sf('chevronLeft')}
          accessibilityLabel={month ? t.prevMonth : t.prevWeek}
          onPress={() => go(stepPeriod(range, from, -1))}
        />
        <Stack.Toolbar.Button
          icon={sf('chevronRight')}
          accessibilityLabel={month ? t.nextMonth : t.nextWeek}
          disabled={isCurrent}
          onPress={() => go(stepPeriod(range, from, 1))}
        />
      </Stack.Toolbar>
      <Screen gap={SPACE.xxl}>
        <View style={styles.rangeRow}>
          <Segmented options={RANGES} value={range} onChange={switchRange} label={t.rangeLabel} />
          <T variant="smallStrong" tone="muted" style={styles.tabular} testID="week-label">
            {isCurrent ? `${periodText} · ${currentText}` : periodText}
          </T>
        </View>

        {error ? (
          <Alert
            actions={
              <Button
                label={da.common.retry}
                icon="refresh"
                variant="quiet"
                onPress={() => void load(range, from)}
              />
            }
          >
            {error}
          </Alert>
        ) : null}

        <View style={[styles.periods, stale && styles.stale]} testID="history-body">
          <GestureDetector gesture={fling}>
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
                  <View style={[styles.bars, month && styles.barsMonth]}>
                    {data.days.map((d) => (
                      <View key={d.date} style={styles.barCol}>
                        {d.entryCount > 0 ? (
                          <View
                            testID="bar"
                            style={[
                              month ? styles.barMonth : styles.bar,
                              {
                                height: `${Math.max(2, pct(d.totals.kcal))}%`,
                                backgroundColor: colors.accent,
                                opacity: d.date === today || !isCurrent ? 1 : 0.8,
                              },
                            ]}
                          />
                        ) : (
                          <View
                            testID="bar-empty"
                            style={[
                              month ? styles.barEmptyMonth : styles.barEmpty,
                              { backgroundColor: colors.surfaceSunken },
                            ]}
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
                {month ? (
                  <MonthLabels days={data.days.map((d) => d.date)} today={today} />
                ) : (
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
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.7}
                        >
                          {t.daysShort[i]}
                        </T>
                        {large ? null : (
                          <T
                            variant="caption"
                            tone="muted"
                            style={styles.tabular}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.7}
                            testID="bar-kcal"
                          >
                            {d.entryCount > 0 ? formatDa(d.totals.kcal, 0) : '–'}
                          </T>
                        )}
                      </View>
                    ))}
                  </View>
                )}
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
          ) : known ? (
            <EmptyState
              icon="history"
              title={month ? t.emptyMonth : t.emptyWeek}
              text={t.emptyWeekHint}
              action={
                <Button
                  label={t.toDiary}
                  icon="diary"
                  variant="secondary"
                  align="center"
                  onPress={() => router.navigate(DIARY_HREF)}
                />
              }
            />
          ) : null}

          {month ? <MonthTable data={data} /> : <WeekTable data={data} />}
          {/* Beta "dietGuidelines" (a week view): renders nothing unless the switch is on. */}
          {month ? null : <DietGuidelinesCard monday={from} />}
        </View>
      </Screen>
    </>
  );
}

/** Day numbers under every 7th bar of the month (1, 8, 15, 22, 29). */
function MonthLabels({ days, today }: { days: string[]; today: string }) {
  return (
    <View
      style={styles.labelsMonth}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {days.map((d) => {
        const day = Number(d.slice(8, 10));
        return (
          <View key={d} style={styles.labelColMonth}>
            {(day - 1) % 7 === 0 ? (
              <T
                variant="caption"
                tone={d === today ? 'accent' : 'muted'}
                style={[styles.monthLabel, styles.tabular]}
                numberOfLines={1}
              >
                {String(day)}
              </T>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function WeekTable({ data }: { data: HistoryResponse }) {
  return (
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
      {data.days.map((d) => {
        const over = data.targets.kcal !== null && d.totals.kcal > data.targets.kcal;
        return (
          <View key={d.date} style={styles.tr} accessible testID={`row-${d.date}`}>
            <View style={styles.dayCell}>
              <T variant="body">{t.days[weekdayIndex(d.date)]}</T>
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
  );
}

/** A month: one row per (part of a) week with its averages over logged days. */
function MonthTable({ data }: { data: HistoryResponse }) {
  return (
    <ListGroup title={t.tableCaption}>
      <View style={[styles.tr, styles.thead]}>
        <T variant="footnote" tone="muted" style={styles.dayCell}>
          {t.week}
        </T>
        <T variant="footnote" tone="muted" style={[styles.numCellBox, styles.right]}>
          {t.averageKcal}
        </T>
        <T variant="footnote" tone="muted" style={[styles.numCell, styles.right]}>
          {t.colProtein}
        </T>
      </View>
      {weeksOf(data.days).map((w) => (
        <View key={w.monday} style={styles.tr} accessible testID={`week-${w.monday}`}>
          <View style={styles.dayCell}>
            <T variant="body">{t.weekNumber(w.week)}</T>
            <T variant="footnote" tone="muted">
              {t.weekLabel(shortDate(w.from), shortDate(w.to))}
            </T>
          </View>
          {w.averages ? (
            <>
              <View style={styles.numCellBox}>
                <T variant="body" style={styles.tabularRight}>
                  {formatDa(w.averages.kcal, 0)}
                </T>
                <T variant="footnote" tone="muted">
                  {t.averageBasis(w.averages.loggedDays)}
                </T>
              </View>
              <T variant="body" tone="muted" style={[styles.numCell, styles.tabular]}>
                {formatDa(w.averages.protein)}
              </T>
            </>
          ) : (
            <T variant="footnote" tone="muted" style={styles.notLogged}>
              {t.notLogged}
            </T>
          )}
        </View>
      ))}
    </ListGroup>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  rangeRow: { gap: SPACE.m, paddingHorizontal: SPACE.l, marginTop: -SPACE.s },
  bold: { fontWeight: '600' },
  tabular: { fontVariant: ['tabular-nums'] },
  tabularRight: { fontVariant: ['tabular-nums'], textAlign: 'right' },
  periods: { gap: SPACE.xxl },
  stale: { opacity: 0.5 },
  chartHead: { flexDirection: 'row', alignItems: 'center', gap: SPACE.m, flexWrap: 'wrap' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bars: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  barsMonth: { gap: 2 },
  barCol: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 6 },
  barMonth: { width: '100%', borderRadius: 2 },
  barEmpty: { width: '100%', height: 6, borderRadius: 3 },
  barEmptyMonth: { width: '100%', height: 4, borderRadius: 2 },
  targetLine: { position: 'absolute', left: -4, right: -4, height: 2 },
  labels: { flexDirection: 'row', gap: 10, marginTop: -4 },
  labelCol: { flex: 1, alignItems: 'center', minWidth: 0 },
  labelsMonth: { flexDirection: 'row', gap: 2, marginTop: -4, minHeight: 18 },
  labelColMonth: { flex: 1, overflow: 'visible' },
  monthLabel: { position: 'absolute', left: 0, width: 40 },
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
