import {
  DIET_GUIDELINES,
  DIET_GUIDELINES_MIN_DAYS,
  DIET_GUIDELINES_NOT_COMPUTABLE_INFO,
  DIET_GUIDELINES_SOURCE,
  type DietGuidelineResult,
  type DietGuidelinesWeek,
  guidelineShare,
} from '@mundfuld/shared';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, ListGroup, Loading, T } from '@/components/ui';
import { da } from '@/i18n/da';
import { longDateDa } from '@/lib/beta-ui';
import { formatDa } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useBetaFeature } from '@/lib/use-beta';
import { RADIUS, SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const t = da.dietGuidelines;
const retrieved = longDateDa(DIET_GUIDELINES_SOURCE.retrieved);

function open(url: string) {
  void WebBrowser.openBrowserAsync(url);
}

function line(g: DietGuidelineResult): string {
  return g.per === 'day'
    ? t.perDay(formatDa(g.value), formatDa(g.amount))
    : t.perWeek(formatDa(g.value), formatDa(g.amount));
}

/**
 * Beta "dietGuidelines" (TODO 8.4) in Historik: "Ugen og kostrådene". Shown only with the
 * switch on (checked here, each time the tab comes into view). Neutral bars in the accent
 * colour, never red; wholegrain as text only (FCDB cannot tell); fewer than 4 logged days →
 * "For få dage …". The guideline pages open in the in-app browser (SFSafariViewController).
 */
export function DietGuidelinesCard({ monday }: { monday: string }) {
  const { api } = useSession();
  const enabled = useBetaFeature('dietGuidelines');
  const [data, setData] = useState<DietGuidelinesWeek | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = useRef(monday);
  shown.current = monday;

  useEffect(() => {
    if (!enabled) return;
    setData(null);
    setError(null);
    api
      .getDietGuidelines(monday)
      .then((w) => {
        if (shown.current === monday) setData(w);
      })
      .catch((err: unknown) => {
        if (shown.current === monday) {
          setError(err instanceof Error ? err.message : da.common.genericError);
        }
      });
  }, [api, enabled, monday]);

  if (!enabled) return null;

  const wholegrain = DIET_GUIDELINES_NOT_COMPUTABLE_INFO.wholegrain;
  return (
    <ListGroup
      title={t.title}
      testID="diet-guidelines"
      footer={
        data?.enough ? (
          <View style={styles.footer}>
            <T variant="footnote" tone="muted">
              {t.weekEstimate}
            </T>
            <T variant="footnote" tone="muted">
              {t.dishes}
            </T>
            {data.excluded.entries > 0 ? (
              <T variant="footnote" tone="muted" testID="diet-excluded">
                {t.excluded(data.excluded.entries)}
              </T>
            ) : null}
            <T variant="footnote" tone="muted">
              {t.disclaimer}
            </T>
            <T variant="footnote" tone="muted">
              {t.source(retrieved)}
            </T>
            <Button
              label={t.sourceLink}
              icon="externalLink"
              variant="quiet"
              accessibilityRole="link"
              onPress={() => open(DIET_GUIDELINES_SOURCE.url)}
            />
          </View>
        ) : undefined
      }
    >
      {data ? (
        !data.enough ? (
          <View style={styles.block} testID="diet-too-few">
            <T variant="bodyStrong">{t.tooFewDays}</T>
            <T variant="small" tone="muted">
              {t.tooFewDaysHint(data.loggedDays, DIET_GUIDELINES_MIN_DAYS)}
            </T>
          </View>
        ) : (
          [
            <View key="intro" style={styles.block}>
              <T variant="small" tone="muted">
                {t.intro(data.loggedDays)}
              </T>
            </View>,
            ...data.guidelines.map((g) => (
              <Guideline key={g.key} g={g} vegetablesPerDay={data.vegetablesPerDay} />
            )),
            <View key="wholegrain" style={styles.block} testID="diet-wholegrain">
              <T variant="bodyStrong">{t.names.wholegrain}</T>
              <T variant="smallStrong">{t.notComputable}</T>
              <T variant="small" tone="muted">
                {`${wholegrain.quote} ${t.wholegrainNote}`}
              </T>
              <Button
                label={t.readMore}
                accessibilityLabel={t.readMoreLabel(t.names.wholegrain)}
                accessibilityRole="link"
                icon="externalLink"
                variant="quiet"
                onPress={() => open(wholegrain.sourceUrl)}
              />
            </View>,
          ]
        )
      ) : error ? (
        <View style={styles.block}>
          <T variant="small" tone="danger">
            {error}
          </T>
        </View>
      ) : (
        <Loading label={t.loading} />
      )}
    </ListGroup>
  );
}

function Guideline({
  g,
  vegetablesPerDay,
}: {
  g: DietGuidelineResult;
  vegetablesPerDay: number | null;
}) {
  const { colors } = useTheme();
  const name = t.names[g.key];
  const note = t.notes[g.key];
  const text = [
    DIET_GUIDELINES[g.key].quote,
    note || null,
    g.key === 'vegetablesFruit' && vegetablesPerDay !== null
      ? t.vegetablesShare(formatDa(vegetablesPerDay))
      : null,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <View style={styles.block} testID="diet-guideline">
      <View style={styles.head}>
        <T variant="bodyStrong" style={styles.flex}>
          {name}
        </T>
        <T variant="footnote" tone="muted" style={styles.amount}>
          {line(g)}
        </T>
      </View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${name}: ${line(g)}`}
        style={[styles.track, { backgroundColor: colors.surfaceSunken }]}
      >
        <View
          testID="diet-bar"
          style={[
            styles.fill,
            { backgroundColor: colors.accent, width: `${guidelineShare(g) * 100}%` },
          ]}
        />
      </View>
      <T variant="small" tone="muted">
        {text}
      </T>
      <Button
        label={t.readMore}
        accessibilityLabel={t.readMoreLabel(name)}
        accessibilityRole="link"
        icon="externalLink"
        variant="quiet"
        onPress={() => open(DIET_GUIDELINES[g.key].sourceUrl)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { paddingHorizontal: SPACE.l, paddingVertical: SPACE.m, gap: SPACE.xs },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: SPACE.m, flexWrap: 'wrap' },
  amount: { fontVariant: ['tabular-nums'], textAlign: 'right' },
  track: { height: 10, borderRadius: RADIUS.pill, overflow: 'hidden', marginVertical: 4 },
  fill: { height: '100%', borderRadius: RADIUS.pill },
  footer: { gap: SPACE.xs },
});
