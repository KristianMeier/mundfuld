import {
  type HistoryResponse,
  IsoDate,
  addIsoDays,
  historyAverages,
  mondayOf,
} from '@mundfuld/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Alert, Body, Button, Card, Screen, Title } from '@/components/ui';
import { da } from '@/i18n/da';
import { ApiError } from '@/lib/api';
import { formatDa, localDateString } from '@/lib/format';
import { useSession } from '@/lib/session';
import { MIN_TOUCH, RADIUS } from '@/theme/tokens';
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
const DASHES = 24;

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
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          onPress={toDiary}
          style={styles.link}
          accessibilityLabel={t.back.replace('← ', '')}
        >
          <Text style={{ color: colors.accent, fontSize: 16 }}>{t.back}</Text>
        </Pressable>
        <Title>{t.title}</Title>
        <View style={styles.weekNav}>
          <NavButton
            label="‹"
            a11y={t.prevWeek}
            onPress={() => setMonday(addIsoDays(monday, -7))}
          />
          <View style={styles.weekCenter}>
            <Text style={[styles.bold, { color: colors.ink }]} testID="week-label">
              {t.weekLabel(shortDate(monday), shortDate(sunday))}
            </Text>
            {!isThisWeek ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setMonday(thisMonday)}
                style={styles.link}
              >
                <Text style={{ color: colors.accent }}>{t.thisWeek}</Text>
              </Pressable>
            ) : null}
          </View>
          <NavButton
            label="›"
            a11y={t.nextWeek}
            disabled={isThisWeek}
            onPress={() => setMonday(addIsoDays(monday, 7))}
          />
        </View>
      </View>

      {error ? (
        <>
          <Alert>{error}</Alert>
          <Button label={da.common.retry} variant="secondary" onPress={() => void load(monday)} />
        </>
      ) : null}

      {!data && !error ? (
        <View accessibilityLabel={da.common.loading} style={styles.loading}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : null}

      {data ? (
        <>
          <Card>
            {data.targets.kcal !== null ? (
              <Text style={{ color: colors.inkMuted, fontSize: 14 }} testID="target-label">
                {t.targetLine(formatDa(data.targets.kcal, 0))}
              </Text>
            ) : null}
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
                          { height: `${pct(d.totals.kcal)}%`, backgroundColor: colors.accent },
                        ]}
                      />
                    ) : (
                      <View
                        testID="bar-empty"
                        style={[styles.barEmpty, { backgroundColor: colors.line }]}
                      />
                    )}
                  </View>
                ))}
              </View>
              {data.targets.kcal !== null ? (
                // RN cannot draw a dashed single-side border on Android, so the line is segments.
                <View
                  testID="target-line"
                  pointerEvents="none"
                  style={[styles.targetLine, { bottom: `${pct(data.targets.kcal)}%` }]}
                >
                  {Array.from({ length: DASHES }, (_, i) => (
                    <View key={i} style={[styles.dash, { backgroundColor: colors.inkMuted }]} />
                  ))}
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
                  <Text style={[styles.small, styles.bold, { color: colors.ink }]}>
                    {t.daysShort[i]}
                  </Text>
                  <Text style={[styles.small, { color: colors.inkMuted }]}>
                    {d.entryCount > 0 ? formatDa(d.totals.kcal, 0) : '–'}
                  </Text>
                </View>
              ))}
            </View>
          </Card>

          <Card>
            <Text accessibilityRole="header" style={[styles.h2, { color: colors.ink }]}>
              {t.averageTitle}
            </Text>
            {averages ? (
              <>
                <View style={styles.avgRow}>
                  <View style={styles.avg}>
                    <Text style={[styles.big, { color: colors.ink }]} testID="avg-kcal">
                      {formatDa(averages.kcal, 0)}
                    </Text>
                    <Text style={{ color: colors.inkMuted }}>{t.averageKcal}</Text>
                  </View>
                  <View style={styles.avg}>
                    <Text style={[styles.big, { color: colors.ink }]} testID="avg-protein">
                      {formatDa(averages.protein)}
                    </Text>
                    <Text style={{ color: colors.inkMuted }}>{t.averageProtein}</Text>
                  </View>
                </View>
                <Body muted>{t.averageBasis(averages.loggedDays)}</Body>
              </>
            ) : (
              <>
                <Text style={[styles.bold, { color: colors.ink }]}>{t.emptyWeek}</Text>
                <Body muted>{t.emptyWeekHint}</Body>
                <Button label={t.toDiary} variant="secondary" onPress={toDiary} />
              </>
            )}
          </Card>

          <Card>
            <Text accessibilityRole="header" style={[styles.h2, { color: colors.ink }]}>
              {t.tableCaption}
            </Text>
            <View style={styles.tr}>
              <Text style={[styles.dayCell, { color: colors.inkMuted }]}>{t.colDay}</Text>
              <Text style={[styles.numCell, { color: colors.inkMuted }]}>{t.colKcal}</Text>
              <Text style={[styles.numCell, { color: colors.inkMuted }]}>{t.colProtein}</Text>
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
                  <Text style={[styles.dayCell, styles.bold, { color: colors.ink }]}>
                    {`${t.days[i]} `}
                    <Text style={{ color: colors.inkMuted, fontWeight: '400' }}>
                      {shortDate(d.date)}
                    </Text>
                  </Text>
                  {d.entryCount > 0 ? (
                    <>
                      <View style={styles.numCellBox}>
                        <Text style={{ color: colors.ink, textAlign: 'right' }}>
                          {formatDa(d.totals.kcal, 0)}
                        </Text>
                        {over ? (
                          <Text style={[styles.small, { color: colors.inkMuted }]}>
                            {t.overTarget}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={[styles.numCell, { color: colors.ink }]}>
                        {formatDa(d.totals.protein)}
                      </Text>
                    </>
                  ) : (
                    <Text style={[styles.notLogged, { color: colors.inkMuted }]}>
                      {t.notLogged}
                    </Text>
                  )}
                </View>
              );
            })}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

function NavButton({
  label,
  a11y,
  onPress,
  disabled,
}: {
  label: string;
  a11y: string;
  onPress(): void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.nav, { borderColor: colors.line }, disabled && styles.disabled]}
    >
      <Text style={{ color: colors.ink, fontSize: 24 }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { gap: 8 },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  weekNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  weekCenter: { alignItems: 'center', flex: 1 },
  nav: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.4 },
  loading: { paddingVertical: 48 },
  bars: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  barCol: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  barEmpty: { width: '100%', height: 4, borderRadius: 2 },
  targetLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dash: { width: 6, height: 2 },
  labels: { flexDirection: 'row', gap: 8 },
  labelCol: { flex: 1, alignItems: 'center' },
  small: { fontSize: 12 },
  bold: { fontWeight: '700' },
  h2: { fontSize: 17, fontWeight: '700' },
  big: { fontSize: 26, fontWeight: '700' },
  avgRow: { flexDirection: 'row', gap: 16 },
  avg: { flex: 1 },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: 8 },
  trBorder: { borderTopWidth: StyleSheet.hairlineWidth },
  dayCell: { flex: 1.6 },
  numCell: { flex: 1, textAlign: 'right' },
  numCellBox: { flex: 1, alignItems: 'flex-end' },
  notLogged: { flex: 2, textAlign: 'right' },
});
