import type { FoodCandidate, Meal, ParseResult, PortionUnit } from '@mundfuld/shared';
import { useRouter } from 'expo-router';
import { type ReactNode, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '@/components/icon';
import { Alert, Button, Card, EmptyState, IconButton, Screen, T } from '@/components/ui';
import { da } from '@/i18n/da';
import { formatDa } from '@/lib/format';
import {
  type AiLogSource,
  type Amount,
  type ReviewRow,
  amountLabel,
  applyPick,
  chooseAlternative,
  entriesFrom,
  reviewTotals,
  rowNutrition,
  rowFromPick,
  rowsFrom,
  skippedLabel,
  unmatchedCount,
} from '@/lib/review';
import { haptic } from '@/lib/haptics';
import { startPick } from '@/lib/pick-store';
import { useSession } from '@/lib/session';
import { MIN_TOUCH, RADIUS, SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AmountEditor } from './amount-editor';
import { MealPicker } from './meal-picker';
import { errorInfo } from './parts';

type Open = 'none' | 'alternatives' | 'amount';

type Props = {
  result: ParseResult;
  logSource: AiLogSource;
  date: string;
  meal: Meal;
  onMealChange: (m: Meal) => void;
  onRetry: () => void;
  onSaved: () => void;
  /** The screen header (title + back), rendered at the top of the scrolling content. */
  header: ReactNode;
};

/**
 * Review screen (SPEC.md F5): the user checks and corrects every AI item before anything is
 * saved – swap to another candidate, edit the amount, remove a line. Names and nutrition come
 * from FCDB/OFF; the server recomputes nutrition when saving (POST /api/diary/entries).
 */
export function ReviewView({
  result,
  logSource,
  date,
  meal,
  onMealChange,
  onRetry,
  onSaved,
  header,
}: Props) {
  const { api } = useSession();
  const [rows, setRows] = useState<ReviewRow[]>(() => rowsFrom(result));
  const [open, setOpen] = useState<Record<string, Open>>({});
  const [units, setUnits] = useState<Record<string, PortionUnit[]>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadingUnits = useRef(new Set<string>());
  const router = useRouter();
  const nextKey = useRef(0);

  /** "Søg selv" (a row key) or "Tilføj vare manuelt" ('new'): open search in pick mode. */
  function pick(target: string) {
    startPick((p) => {
      if (target === 'new') {
        const key = `manual-${nextKey.current++}`;
        setRows((rs) => [...rs, rowFromPick(key, p)]);
      } else {
        update(target, (row) => applyPick(row, p));
      }
      setOpen((o) => ({ ...o, [target]: 'none' }));
    });
    router.push('/pick');
  }

  const totals = reviewTotals(rows);
  const unmatched = unmatchedCount(rows);
  const savable = rows.length - unmatched;

  function update(key: string, fn: (r: ReviewRow) => ReviewRow) {
    setRows((rs) => rs.map((r) => (r.key === key ? fn(r) : r)));
  }

  async function toggle(row: ReviewRow, panel: Exclude<Open, 'none'>) {
    const next = (open[row.key] ?? 'none') === panel ? 'none' : panel;
    setOpen((o) => ({ ...o, [row.key]: next }));
    const id = row.candidate?.foodId;
    if (next !== 'amount' || !id || units[id] || loadingUnits.current.has(id)) return;
    loadingUnits.current.add(id);
    try {
      const detail = await api.getFoodDetail(id);
      setUnits((u) => ({ ...u, [id]: detail.portionUnits }));
    } catch (err) {
      setError(errorInfo(err).message);
    } finally {
      loadingUnits.current.delete(id);
    }
  }

  function choose(row: ReviewRow, alt: FoodCandidate) {
    update(row.key, (r) => chooseAlternative(r, alt));
    setOpen((o) => ({ ...o, [row.key]: 'none' }));
  }

  function setAmount(row: ReviewRow, amount: Amount | null) {
    // An invalid input keeps the last valid amount (like the web).
    if (amount) update(row.key, (r) => ({ ...r, amount }));
  }

  function remove(row: ReviewRow) {
    setRows((rs) => rs.filter((r) => r.key !== row.key));
  }

  async function save() {
    const body = entriesFrom(rows, { date, meal, aiRequestId: result.aiRequestId, logSource });
    if (!body) return setError(da.review.nothingToSave);
    setError(null);
    setBusy(true);
    try {
      await api.saveEntries(body);
      haptic.success();
      onSaved();
    } catch (err) {
      setError(errorInfo(err).message);
      setBusy(false);
    }
  }

  if (result.items.length === 0) {
    return (
      <Screen gap={SPACE.xl}>
        {header}
        <EmptyState
          icon="search"
          title={result.skipped.length ? da.aiLog.review.skippedTitle : da.review.noItemsTitle}
          text={
            result.skipped.length
              ? result.skipped.map(skippedLabel).join('\n')
              : (result.noFoodReason ?? da.review.noItems)
          }
          action={<Button label={da.review.tryAgain} icon="refresh" onPress={onRetry} />}
        />
      </Screen>
    );
  }

  const footer =
    rows.length > 0 ? (
      <>
        <View style={styles.total} testID="total">
          <T variant="bodyStrong">{da.review.total}</T>
          <T variant="bodyStrong" style={styles.tabular}>
            {`${formatDa(totals.kcal, 0)} ${da.units.kcal}`}
            <T variant="small" tone="muted">
              {` · ${formatDa(totals.protein)} ${da.units.g} ${da.review.protein}`}
            </T>
          </T>
        </View>
        <Button
          label={busy ? da.review.saving : da.review.save}
          icon="check"
          onPress={() => void save()}
          busy={busy}
          disabled={savable === 0}
        />
      </>
    ) : undefined;

  return (
    <Screen gap={SPACE.xl} footer={footer}>
      {header}
      <View style={styles.list}>
        <T variant="small" tone="muted">
          {da.review.intro}
        </T>
        {result.transcript ? (
          <Alert tone="info" title={da.aiLog.review.youSaid}>
            {`“${result.transcript}”`}
          </Alert>
        ) : null}
        {result.note ? (
          <Alert tone="info" title={da.aiLog.review.aiNote}>
            {result.note}
          </Alert>
        ) : null}
        {result.skipped.length ? (
          <Alert>{result.skipped.map(skippedLabel).join('\n')}</Alert>
        ) : null}

        {rows.length === 0 ? (
          <EmptyState
            icon="utensils"
            title={da.aiLog.review.allRemovedTitle}
            text={da.aiLog.review.allRemoved}
            action={
              <Button
                label={da.review.tryAgain}
                icon="refresh"
                variant="secondary"
                onPress={onRetry}
              />
            }
          />
        ) : (
          rows.map((row) => (
            <ReviewLine
              key={row.key}
              row={row}
              open={open[row.key] ?? 'none'}
              units={row.candidate ? units[row.candidate.foodId] : undefined}
              onToggle={(panel) => void toggle(row, panel)}
              onChoose={(alt) => choose(row, alt)}
              onAmount={(a) => setAmount(row, a)}
              onDelete={() => remove(row)}
              onSearch={() => pick(row.key)}
            />
          ))
        )}

        <Button
          label={da.aiLog.review.addManual}
          icon="plus"
          variant="quiet"
          onPress={() => pick('new')}
        />

        {rows.length > 0 ? (
          <>
            <MealPicker value={meal} onChange={onMealChange} />
            {unmatched > 0 ? (
              <T variant="caption" tone="muted">
                {da.review.unmatched(unmatched)}
              </T>
            ) : null}
            {error ? <Alert>{error}</Alert> : null}
            <Button
              label={da.review.tryAgain}
              icon="refresh"
              variant="secondary"
              onPress={onRetry}
              disabled={busy}
            />
          </>
        ) : null}
      </View>
    </Screen>
  );
}

function ReviewLine({
  row,
  open,
  units,
  onToggle,
  onChoose,
  onAmount,
  onDelete,
  onSearch,
}: {
  row: ReviewRow;
  open: Open;
  units: PortionUnit[] | undefined;
  onToggle: (panel: Exclude<Open, 'none'>) => void;
  onChoose: (alt: FoodCandidate) => void;
  onAmount: (a: Amount | null) => void;
  onDelete: () => void;
  onSearch: () => void;
}) {
  const { colors } = useTheme();
  const c = row.candidate;
  const name = c?.name ?? row.aiName;
  const nutrition = rowNutrition(row);
  const showAlternatives = open === 'alternatives' || !c;

  return (
    <Card gap={SPACE.s} style={!c ? { borderColor: colors.danger } : undefined}>
      <View style={styles.lineHead}>
        <View style={styles.flex}>
          {c ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={da.aiLog.review.showAlternatives(c.name)}
              accessibilityState={{ expanded: open === 'alternatives' }}
              onPress={() => onToggle('alternatives')}
              style={({ pressed }) => [styles.nameButton, pressed && { opacity: 0.7 }]}
            >
              <T variant="heading" style={styles.flexShrink}>
                {c.name}
              </T>
              <View style={styles.chevron}>
                <Icon
                  name={open === 'alternatives' ? 'chevronDown' : 'chevronRight'}
                  size={18}
                  color={colors.inkMuted}
                />
              </View>
            </Pressable>
          ) : (
            <View style={styles.nameButton}>
              <View style={styles.flexShrink}>
                <T variant="heading">{row.aiName}</T>
                <T variant="small" tone="danger">
                  {da.review.noMatch}
                </T>
              </View>
            </View>
          )}
        </View>
        <IconButton
          icon="trash"
          label={da.review.deleteLabel(name)}
          tone="muted"
          onPress={onDelete}
        />
      </View>

      {c ? (
        <View style={styles.metaRow}>
          <T variant="caption" tone="muted">
            {sourceLabel(c)}
          </T>
          {row.needsReview ? (
            <View style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
              <Icon name="info" size={14} color={colors.accent} />
              <T variant="caption" tone="accent">
                {da.review.needsReview}
              </T>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.amountRow}>
        {c ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              open === 'amount'
                ? da.aiLog.review.doneAmountLabel(c.name)
                : da.aiLog.review.editAmountLabel(c.name)
            }
            accessibilityState={{ expanded: open === 'amount' }}
            onPress={() => onToggle('amount')}
            hitSlop={4}
            style={({ pressed }) => [
              styles.amountChip,
              {
                backgroundColor: open === 'amount' ? colors.accentSoft : colors.surfaceSunken,
              },
              pressed && { opacity: 0.8 },
            ]}
          >
            <T variant="smallStrong" testID="amount">
              {amountLabel(row.amount)}
            </T>
            <Icon name={open === 'amount' ? 'check' : 'pencil'} size={16} color={colors.accent} />
          </Pressable>
        ) : (
          <T variant="smallStrong" testID="amount">
            {amountLabel(row.amount)}
          </T>
        )}
        {nutrition ? (
          <T variant="small" tone="muted" style={styles.tabular}>
            {`${formatDa(nutrition.kcal, 0)} ${da.units.kcal} · ${formatDa(nutrition.protein)} ${da.units.g} ${da.review.protein}`}
          </T>
        ) : null}
      </View>
      {open === 'amount' && c ? (
        units ? (
          <AmountEditor
            key={c.foodId}
            name={c.name}
            per100g={c.per100g}
            units={units}
            initial={row.amount}
            onChange={onAmount}
          />
        ) : (
          <T variant="small" tone="muted">
            {da.aiLog.amount.loadingUnits}
          </T>
        )
      ) : null}

      {showAlternatives ? (
        <View style={styles.alts}>
          {row.alternatives.length ? (
            <>
              <T variant="smallStrong" tone="muted">
                {da.aiLog.review.alternatives}
              </T>
              <View style={[styles.altList, { borderColor: colors.line }]}>
                {row.alternatives.map((alt, i) => (
                  <Pressable
                    key={alt.foodId}
                    accessibilityRole="button"
                    accessibilityLabel={`${alt.name}, ${formatDa(alt.per100g.kcal, 0)} ${da.units.kcal} ${da.aiLog.review.per100}`}
                    onPress={() => onChoose(alt)}
                    style={({ pressed }) => [
                      styles.alt,
                      i > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderColor: colors.line,
                      },
                      pressed && { backgroundColor: colors.surfaceSunken },
                    ]}
                  >
                    <T variant="small" style={styles.flex}>
                      {alt.name}
                    </T>
                    <T variant="caption" tone="muted" style={styles.tabular}>
                      {`${formatDa(alt.per100g.kcal, 0)} ${da.units.kcal} ${da.aiLog.review.per100}`}
                    </T>
                  </Pressable>
                ))}
              </View>
            </>
          ) : !c ? (
            <T variant="small" tone="muted">
              {da.aiLog.review.noMatchHint}
            </T>
          ) : null}
          <Button
            label={da.aiLog.review.searchSelf}
            icon="search"
            variant="quiet"
            onPress={onSearch}
          />
        </View>
      ) : null}
    </Card>
  );
}

function sourceLabel(c: FoodCandidate): string {
  return c.source === 'off' ? 'Open Food Facts' : c.source === 'fcdb' ? da.review.source : '';
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  list: { gap: SPACE.l },
  nameButton: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chevron: { paddingTop: 2 },
  lineHead: { flexDirection: 'row', gap: SPACE.s, alignItems: 'flex-start' },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACE.s,
    marginTop: -8,
  },
  amountChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: RADIUS.pill,
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  amountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACE.m,
    flexWrap: 'wrap',
  },
  alts: { gap: SPACE.s },
  altList: { borderWidth: 1, borderRadius: RADIUS.control, overflow: 'hidden' },
  alt: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    paddingHorizontal: SPACE.m,
    paddingVertical: SPACE.s,
  },
  total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
});
