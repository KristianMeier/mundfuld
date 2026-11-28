import type { FoodSourceInfo, Per100g } from '@mundfuld/shared';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { da } from '@/i18n/da';
import { ApiError } from '@/lib/api';
import { formatDa, formatNutrientGrams } from '@/lib/format';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Sheet } from './sheet';
import { Alert, Button, IconButton, T } from './ui';

const t = da.sources;
const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'salt'] as const;
type Nutrient = (typeof NUTRIENTS)[number];

/** "237 kcal", "11,3 g", "0,15 g" – or "Ikke oplyst i kilden" (never 0) when the source has none. */
export function sourceValue(per100g: Per100g, key: Nutrient): string {
  const v = per100g[key];
  if (v === null) return t.missing;
  return key === 'kcal' ? `${formatDa(v, 0)} kcal` : `${formatNutrientGrams(v)} g`;
}

/** "28. nov. 2026 kl. 14.05" without Intl (identical in Hermes and Jest). */
export function fetchedLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const months = [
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
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getDate()}. ${months[d.getMonth()]} ${d.getFullYear()} kl. ${pad(d.getHours())}.${pad(d.getMinutes())}`;
}

/**
 * Beta "sources" (TODO 8.1): an ⓘ button that opens a sheet with where the food's nutrition
 * values come from (GET /api/foods/:id/source, fetched on first open). Same content as the
 * web's <app-source-info>. Only render it when the beta switch is on.
 */
export function SourceInfo({
  foodId,
  name,
  aiFound = false,
}: {
  foodId: string;
  /** The food's name, for the button's accessible name. */
  name: string;
  /** On the review screen: the AI found food and amount, the numbers come from the source. */
  aiFound?: boolean;
}) {
  const { api } = useSession();
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<FoodSourceInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function show() {
    setOpen(true);
    if (info?.foodId === foodId) return;
    setError(null);
    setInfo(null);
    try {
      setInfo(await api.foodSource(foodId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : da.common.genericError);
    }
  }

  return (
    <>
      <IconButton
        icon="info"
        label={t.open(name)}
        tone="muted"
        size={36}
        onPress={() => void show()}
        testID="source-info"
      />
      <Sheet visible={open} title={t.title} onClose={() => setOpen(false)}>
        {info ? (
          <SourceCard info={info} aiFound={aiFound} />
        ) : error ? (
          <Alert>{error}</Alert>
        ) : (
          <T tone="muted" accessibilityLiveRegion="polite">
            {t.loading}
          </T>
        )}
      </Sheet>
    </>
  );
}

function SourceCard({ info, aiFound }: { info: FoodSourceInfo; aiFound: boolean }) {
  const { colors } = useTheme();
  const row = (label: string, value: string, muted = false, testID?: string) => (
    <View style={[styles.row, { borderColor: colors.line }]} key={label} testID={testID}>
      <T variant="small" tone="muted" style={styles.flex}>
        {label}
      </T>
      <T variant="smallStrong" tone={muted ? 'muted' : 'ink'} style={styles.tabular}>
        {value}
      </T>
    </View>
  );
  return (
    <View style={styles.card} testID="source-card">
      {info.fcdb ? (
        <>
          <T variant="bodyStrong">{t.fcdbName(info.fcdb.version)}</T>
          {row(t.fcdbFoodId, info.fcdb.foodId)}
          {row(t.fcdbGroup, info.fcdb.foodGroup ?? t.missing, info.fcdb.foodGroup === null)}
          <Button
            label={t.doi}
            icon="externalLink"
            variant="quiet"
            accessibilityRole="link"
            onPress={() => void WebBrowser.openBrowserAsync(info.fcdb?.doiUrl ?? '')}
          />
        </>
      ) : info.off ? (
        <>
          <T variant="bodyStrong">{t.offName}</T>
          {row(t.offBarcode, info.off.barcode)}
          {info.off.fetchedAt ? row(t.offFetched, fetchedLabel(info.off.fetchedAt)) : null}
          <Button
            label={t.offProduct}
            icon="externalLink"
            variant="quiet"
            accessibilityRole="link"
            onPress={() => void WebBrowser.openBrowserAsync(info.off?.productUrl ?? '')}
          />
          <T variant="small">{t.offVolunteers}</T>
        </>
      ) : (
        <T variant="bodyStrong">{t.customName}</T>
      )}
      <T variant="footnote" tone="muted" style={styles.per100}>
        {t.per100}
      </T>
      <View testID="source-values">
        {NUTRIENTS.map((n) =>
          row(
            t.nutrients[n],
            sourceValue(info.per100g, n),
            info.per100g[n] === null,
            `source-${n}`,
          ),
        )}
      </View>
      {aiFound ? (
        <T variant="small" testID="source-ai">
          {t.aiFound}
        </T>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACE.s },
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  per100: { marginTop: SPACE.s },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: SPACE.m,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
