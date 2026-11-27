import type { FoodCandidate, Meal, ParseResult, PortionUnit } from '@mundfuld/shared';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Alert, Body, Button, Card } from '@/components/ui';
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
import { startPick } from '@/lib/pick-store';
import { useSession } from '@/lib/session';
import { MIN_TOUCH, RADIUS } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AmountEditor } from './amount-editor';
import { MealPicker } from './meal-picker';
import { LinkButton, errorInfo } from './parts';

type Open = 'none' | 'alternatives' | 'amount';

type Props = {
  result: ParseResult;
  logSource: AiLogSource;
  date: string;
  meal: Meal;
  onMealChange: (m: Meal) => void;
  onRetry: () => void;
  onSaved: () => void;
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
}: Props) {
  const { api } = useSession();
  const { colors } = useTheme();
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
    router.push('/search?pick=1');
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
      onSaved();
    } catch (err) {
      setError(errorInfo(err).message);
      setBusy(false);
    }
  }

  if (result.items.length === 0) {
    return (
      <Card>
        <Text accessibilityRole="header" style={[styles.cardTitle, { color: colors.ink }]}>
          {result.skipped.length ? da.aiLog.review.skippedTitle : da.review.noItemsTitle}
        </Text>
        {result.skipped.length ? (
          result.skipped.map((s, i) => <Body key={`skipped-${i}`}>{skippedLabel(s)}</Body>)
        ) : (
          <Body>{result.noFoodReason ?? da.review.noItems}</Body>
        )}
        <Button label={da.review.tryAgain} onPress={onRetry} />
      </Card>
    );
  }

  return (
    <View style={styles.list}>
      <Body muted>{da.review.intro}</Body>
      {result.transcript ? (
        <Body muted>{`${da.aiLog.review.youSaid}: “${result.transcript}”`}</Body>
      ) : null}
      {result.note ? <Body>{`${da.aiLog.review.aiNote}: ${result.note}`}</Body> : null}
      {result.skipped.length ? <Alert>{result.skipped.map(skippedLabel).join('\n')}</Alert> : null}

      {rows.length === 0 ? (
        <Card>
          <Text accessibilityRole="header" style={[styles.cardTitle, { color: colors.ink }]}>
            {da.aiLog.review.allRemovedTitle}
          </Text>
          <Body>{da.aiLog.review.allRemoved}</Body>
          <Button label={da.review.tryAgain} variant="secondary" onPress={onRetry} />
        </Card>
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

      {rows.length > 0 ? (
        <>
          <View style={styles.total} testID="total">
            <Text style={[styles.totalText, { color: colors.ink }]}>{da.review.total}</Text>
            <Text style={[styles.totalText, { color: colors.ink }]}>
              {`${formatDa(totals.kcal, 0)} ${da.units.kcal} · ${formatDa(totals.protein)} ${da.units.g} ${da.review.protein}`}
            </Text>
          </View>
          <MealPicker value={meal} onChange={onMealChange} />
          {error ? <Alert>{error}</Alert> : null}
          {unmatched > 0 ? <Body muted>{da.review.unmatched(unmatched)}</Body> : null}
          <Button
            label={busy ? da.review.saving : da.review.save}
            onPress={() => void save()}
            busy={busy}
            disabled={savable === 0}
          />
          <Button
            label={da.review.tryAgain}
            variant="secondary"
            onPress={onRetry}
            disabled={busy}
          />
        </>
      ) : null}
      <Button label={da.aiLog.review.addManual} variant="secondary" onPress={() => pick('new')} />
    </View>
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
    <Card>
      <View style={styles.lineHead}>
        <View style={styles.flex}>
          {c ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={da.aiLog.review.showAlternatives(c.name)}
              accessibilityState={{ expanded: open === 'alternatives' }}
              onPress={() => onToggle('alternatives')}
              style={styles.nameButton}
            >
              <Text style={[styles.cardTitle, styles.underline, { color: colors.ink }]}>
                {c.name}
              </Text>
            </Pressable>
          ) : (
            <>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>{row.aiName}</Text>
              <Text style={{ color: colors.danger }}>{da.review.noMatch}</Text>
            </>
          )}
          {c && row.needsReview ? (
            <Text style={[styles.badge, { color: colors.accent, borderColor: colors.accent }]}>
              {da.review.needsReview}
            </Text>
          ) : null}
        </View>
        <Button
          label={da.review.delete}
          accessibilityLabel={da.review.deleteLabel(name)}
          variant="secondary"
          onPress={onDelete}
        />
      </View>

      <View style={styles.amountRow}>
        <Text style={{ color: colors.ink }} testID="amount">
          {amountLabel(row.amount)}
        </Text>
        {nutrition ? (
          <Text style={{ color: colors.inkMuted }}>
            {`${formatDa(nutrition.kcal, 0)} ${da.units.kcal} · ${formatDa(nutrition.protein)} ${da.units.g} ${da.review.protein}`}
          </Text>
        ) : null}
      </View>
      {c ? <Text style={[styles.source, { color: colors.inkMuted }]}>{sourceLabel(c)}</Text> : null}

      {c ? (
        <LinkButton
          label={open === 'amount' ? da.aiLog.review.doneAmount : da.aiLog.review.editAmount}
          accessibilityLabel={
            open === 'amount'
              ? da.aiLog.review.doneAmountLabel(c.name)
              : da.aiLog.review.editAmountLabel(c.name)
          }
          onPress={() => onToggle('amount')}
        />
      ) : null}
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
          <Text style={{ color: colors.inkMuted }}>{da.aiLog.amount.loadingUnits}</Text>
        )
      ) : null}

      {showAlternatives ? (
        <View style={styles.alts}>
          {row.alternatives.length ? (
            <>
              <Text style={[styles.label, { color: colors.ink }]}>
                {da.aiLog.review.alternatives}
              </Text>
              {row.alternatives.map((alt) => (
                <Pressable
                  key={alt.foodId}
                  accessibilityRole="button"
                  accessibilityLabel={`${alt.name}, ${formatDa(alt.per100g.kcal, 0)} ${da.units.kcal} ${da.aiLog.review.per100}`}
                  onPress={() => onChoose(alt)}
                  style={[styles.alt, { borderColor: colors.line }]}
                >
                  <Text style={[styles.flex, { color: colors.ink }]}>{alt.name}</Text>
                  <Text style={{ color: colors.inkMuted }}>
                    {`${formatDa(alt.per100g.kcal, 0)} ${da.units.kcal} ${da.aiLog.review.per100}`}
                  </Text>
                </Pressable>
              ))}
            </>
          ) : !c ? (
            <Text style={{ color: colors.inkMuted }}>{da.aiLog.review.noMatchHint}</Text>
          ) : null}
          <LinkButton label={da.aiLog.review.searchSelf} onPress={onSearch} />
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
  list: { gap: 16 },
  cardTitle: { fontSize: 17, fontWeight: '700' },
  underline: { textDecorationLine: 'underline' },
  nameButton: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  lineHead: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontWeight: '600',
    marginTop: 4,
  },
  amountRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  source: { fontSize: 13 },
  label: { fontSize: 14, fontWeight: '600' },
  alts: { gap: 4 },
  alt: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: 1,
    paddingVertical: 8,
  },
  total: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    borderRadius: RADIUS,
  },
  totalText: { fontWeight: '700', fontSize: 16 },
});
