import {
  type HistoryResponse,
  IsoDate,
  addIsoDays,
  historyAverages,
  mondayOf,
} from '@mundfuld/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { DIARY_HREF } from '@/lib/routes';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Header,
  IconButton,
  Loading,
  Screen,
  SectionHeading,
  T,
} from '@/components/ui';
import { da } from '@/i18n/da';
import { ApiError } from '@/lib/api';
import { formatDa, localDateString } from '@/lib/format';
import { useSession } from '@/lib/session';
import { RADIUS, SPACE } from '@/theme/tokens';
import { font } from '@/theme/type';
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
 * "over målet" in the table. Param: ?uge=YYYY-MM-DD (any day in the week).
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

  const [data, setData] = useState<HistoryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (from: string, alive: () => boolean = () => true) => {
      setError(null);
      setData(null);
      try {
        const res = await api.getHistory(from, addIsoDays(from, 6));
        if (alive()) setData(res);
      } catch (err) {
        if (alive()) setError(err instanceof ApiError ? err.message : da.common.genericError);
      }
    },
    [api],
  );

  useEffect(() => {
    let alive = true;
    void load(monday, () => alive);
    return () => {
      alive = false;
    };
  }, [load, monday]);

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

  return (
    <Screen inTabs gap={SPACE.xl}>
      <Header title={t.title} />

      <View style={styles.weekNav}>
        <IconButton
          icon="chevronLeft"
          label={t.prevWeek}
          variant="raised"
          onPress={() => setMonday(addIsoDays(monday, -7))}
        />
        <View style={styles.weekCenter}>
          <T variant="bodyStrong" style={styles.tabular} testID="week-label">
            {t.weekLabel(shortDate(monday), shortDate(sunday))}
          </T>
          {!isThisWeek ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.thisWeek}
              onPress={() => setMonday(thisMonday)}
              hitSlop={12}
              style={({ pressed }) => [
                styles.pill,
                { backgroundColor: colors.accentSoft },
                pressed && { opacity: 0.8 },
              ]}
            >
              <T variant="caption" tone="accent" style={styles.bold}>
                {t.thisWeekShort}
              </T>
            </Pressable>
          ) : (
            <T variant="caption" tone="muted">
              {t.currentWeek}
            </T>
          )}
        </View>
        <IconButton
          icon="chevronRight"
          label={t.nextWeek}
          variant="raised"
          disabled={isThisWeek}
          onPress={() => setMonday(addIsoDays(monday, 7))}
        />
      </View>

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
        <>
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
                  <T variant="caption" tone="muted" testID="target-label">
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
                            opacity: d.date === today || !isThisWeek ? 1 : 0.85,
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
                      stroke={colors.ink}
                      strokeOpacity={0.55}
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
                    variant="caption"
                    tone={d.date === today ? 'accent' : 'ink'}
                    style={styles.bold}
                  >
                    {t.daysShort[i]}
                  </T>
                  <T variant="caption" tone="muted" style={styles.tabularSmall}>
                    {d.entryCount > 0 ? formatDa(d.totals.kcal, 0) : '–'}
                  </T>
                </View>
              ))}
            </View>
          </Card>

          {averages ? (
            <Card>
              <T variant="heading" accessibilityRole="header">
                {t.averageTitle}
              </T>
              <View style={styles.avgRow}>
                <View style={styles.avg}>
                  <T variant="title" style={styles.tabular} testID="avg-kcal">
                    {formatDa(averages.kcal, 0)}
                  </T>
                  <T variant="small" tone="muted">
                    {t.averageKcal}
                  </T>
                </View>
                <View style={[styles.avgDivider, { backgroundColor: colors.line }]} />
                <View style={styles.avg}>
                  <T variant="title" style={styles.tabular} testID="avg-protein">
                    {formatDa(averages.protein)}
                  </T>
                  <T variant="small" tone="muted">
                    {t.averageProtein}
                  </T>
                </View>
              </View>
              <T variant="caption" tone="muted">
                {t.averageBasis(averages.loggedDays)}
              </T>
            </Card>
          ) : (
            <EmptyState
              icon="history"
              title={t.emptyWeek}
              text={t.emptyWeekHint}
              action={
                <Button label={t.toDiary} icon="diary" variant="secondary" onPress={toDiary} />
              }
            />
          )}

          <View style={styles.section}>
            <SectionHeading title={t.tableCaption} />
            <Card padded={false}>
              <View style={[styles.tr, styles.thead]}>
                <T variant="caption" tone="muted" style={styles.dayCell}>
                  {t.colDay}
                </T>
                <T variant="caption" tone="muted" style={styles.numCell}>
                  {t.colKcal}
                </T>
                <T variant="caption" tone="muted" style={styles.numCell}>
                  {t.colProtein}
                </T>
              </View>
              {data.days.map((d, i) => {
                const over = data.targets.kcal !== null && d.totals.kcal > data.targets.kcal;
                return (
                  <View
                    key={d.date}
                    style={[styles.tr, styles.trBorder, { borderTopColor: colors.line }]}
                    accessible
                    testID={`row-${d.date}`}
                  >
                    <View style={styles.dayCell}>
                      <T variant="smallStrong">{t.days[i]}</T>
                      <T variant="caption" tone="muted">
                        {shortDate(d.date)}
                      </T>
                    </View>
                    {d.entryCount > 0 ? (
                      <>
                        <View style={styles.numCellBox}>
                          <T variant="smallStrong" style={styles.tabularRight}>
                            {formatDa(d.totals.kcal, 0)}
                          </T>
                          {over ? (
                            <T variant="caption" tone="muted">
                              {t.overTarget}
                            </T>
                          ) : null}
                        </View>
                        <T variant="small" style={[styles.numCell, styles.tabular]}>
                          {formatDa(d.totals.protein)}
                        </T>
                      </>
                    ) : (
                      <T variant="small" tone="muted" style={styles.notLogged}>
                        {t.notLogged}
                      </T>
                    )}
                  </View>
                );
              })}
            </Card>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: font(700),
  tabular: { fontVariant: ['tabular-nums'] },
  tabularSmall: { fontVariant: ['tabular-nums'], fontSize: 12 },
  tabularRight: { fontVariant: ['tabular-nums'], textAlign: 'right' },
  weekNav: { flexDirection: 'row', alignItems: 'center', gap: SPACE.m },
  weekCenter: { alignItems: 'center', flex: 1, gap: 2 },
  pill: { borderRadius: RADIUS.pill, paddingHorizontal: 10, paddingVertical: 2 },
  chartHead: { flexDirection: 'row', alignItems: 'center', gap: SPACE.m, flexWrap: 'wrap' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bars: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  barCol: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderTopLeftRadius: 8, borderTopRightRadius: 8, borderRadius: 4 },
  barEmpty: { width: '100%', height: 6, borderRadius: 3 },
  targetLine: { position: 'absolute', left: -4, right: -4, height: 2 },
  labels: { flexDirection: 'row', gap: 10, marginTop: -4 },
  labelCol: { flex: 1, alignItems: 'center' },
  avgRow: { flexDirection: 'row', gap: SPACE.l, alignItems: 'stretch' },
  avg: { flex: 1 },
  avgDivider: { width: StyleSheet.hairlineWidth },
  section: { gap: SPACE.s },
  thead: { minHeight: 40 },
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACE.l,
    paddingVertical: SPACE.s,
    gap: SPACE.s,
    minHeight: 56,
  },
  trBorder: { borderTopWidth: StyleSheet.hairlineWidth },
  dayCell: { flex: 1.6 },
  numCell: { flex: 1, textAlign: 'right' },
  numCellBox: { flex: 1, alignItems: 'flex-end' },
  notLogged: { flex: 2, textAlign: 'right' },
});
