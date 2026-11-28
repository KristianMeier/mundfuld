import {
  type FoodCandidate,
  MEAL_ORDER,
  type Meal,
  type ParseResult,
  type PortionUnit,
} from '@mundfuld/shared';
import { useRouter } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Pressable, Alert as RNAlert, StyleSheet, View } from 'react-native';
import { Icon } from '@/components/icon';
import { Alert, Button, EmptyState, IconButton, ListGroup, Screen, T } from '@/components/ui';
import { da } from '@/i18n/da';
import { SourceInfo } from '@/components/source-info';
import { showActions } from '@/lib/action-menu';
import { useBetaFlags } from '@/lib/beta-flags';
import { formatDa, formatDayDa, localDateString, localTimeString } from '@/lib/format';
import { offlineQueue } from '@/lib/offline-queue';
import {
  type AiLogSource,
  type Amount,
  DAY_OPTIONS,
  type RefineChangeKind,
  type ReviewGroup,
  type ReviewRow,
  amountLabel,
  applyPick,
  applyRefine,
  chooseAlternative,
  entriesFrom,
  groupRows,
  hasOwnTimes,
  moveGroup,
  refineItems,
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
import { useLargeText } from '@/lib/use-large-text';
import { MIN_TOUCH, RADIUS, SPACE } from '@/theme/tokens';
import { font } from '@/theme/type';
import { useTheme } from '@/theme/use-theme';
import { AmountEditor } from './amount-editor';
import { MealPicker } from './meal-picker';
import { errorInfo } from './parts';
import {
  RefinePanel,
  type RefinePanelHandle,
  RefineStatus,
  type RefineSubmit,
} from './refine-panel';

type Open = 'none' | 'alternatives' | 'amount';

/** How long a row changed by a correction stays highlighted (as on web). */
export const REFINE_HIGHLIGHT_MS = 6000;

const CHANGED_LABEL: Record<RefineChangeKind, string> = {
  added: da.refine.added,
  updated: da.refine.updated,
  replaced: da.refine.replaced,
};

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
  /** Beta "canteen": the saved place the entries are logged at. */
  placeId?: string | null;
  /** "Luk" in the all-removed state: back to the diary. */
  onClose?: () => void;
  /** True while there is something to lose (rows left to save); the screen guards leaving. */
  onDirtyChange?: (dirty: boolean) => void;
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
  placeId = null,
  onClose,
  onDirtyChange,
}: Props) {
  const { api } = useSession();
  const beta = useBetaFlags();
  const sourcesOn = beta.has('sources');
  const refineOn = beta.has('refine');
  const [refining, setRefining] = useState(false);
  const [changed, setChanged] = useState<Map<string, RefineChangeKind>>(new Map());
  const [refineLines, setRefineLines] = useState<string[]>([]);
  const [undoRows, setUndoRows] = useState<ReviewRow[] | null>(null);
  const refinePanel = useRef<RefinePanelHandle>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
    },
    [],
  );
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

  const large = useLargeText();
  const dirty = rows.length > 0;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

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

  // Beta "multiMeal": time words put items on other days/meals; the review groups them.
  const grouped = beta.has('multiMeal') && hasOwnTimes(rows);

  /** "I dag"/"I går"/"For 3 dage siden"; offset 0 is the chosen date. */
  function dayLabel(offset: number): string {
    if (offset === 0) {
      return date === localDateString() ? da.multiMeal.today : capitalize(formatDayDa(date));
    }
    return offset === -1 ? da.multiMeal.yesterday : da.multiMeal.daysAgo(-offset);
  }

  function moveGroupTo(group: ReviewGroup, kind: 'day' | 'meal') {
    haptic.selection();
    const move = (to: { offset: number; meal: Meal }) =>
      setRows((rs) => moveGroup(rs, group, meal, to));
    if (kind === 'day') {
      showActions(
        `${da.multiMeal.moveLabel(group.label)}: ${da.multiMeal.day}`,
        DAY_OPTIONS.map((o) => ({
          label: dayLabel(o),
          onPress: () => move({ offset: o, meal: group.meal }),
        })),
      );
    } else {
      showActions(
        `${da.multiMeal.moveLabel(group.label)}: ${da.review.meal}`,
        MEAL_ORDER.map((m) => ({
          label: da.diary.meals[m],
          onPress: () => move({ offset: group.offset, meal: m }),
        })),
      );
    }
  }

  function highlight(next: Map<string, RefineChangeKind>) {
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    setChanged(next);
    if (next.size) {
      highlightTimer.current = setTimeout(() => setChanged(new Map()), REFINE_HIGHLIGHT_MS);
    }
  }

  /** Beta "refine": sends the current rows + the correction and applies the edit list. */
  async function refineWith(submit: RefineSubmit) {
    if (refining) return;
    const sent = rows;
    setRefining(true);
    setError(null);
    try {
      const res = await api.refine({
        items: refineItems(sent),
        correction: submit.text,
        localTime: localTimeString(),
        meal,
        ...(submit.aiRequestId ? { aiRequestId: submit.aiRequestId } : {}),
      });
      const applied = applyRefine(sent, res, () => `refine-${nextKey.current++}`);
      const lines = [da.refine.changed(res.changes.length)];
      for (const name of applied.removed) lines.push(da.refine.removed(name));
      for (const s of res.skipped) lines.push(skippedLabel(s));
      if (res.note) lines.push(res.note);
      if (res.changes.length) {
        setUndoRows(sent);
        setRows(applied.rows);
        highlight(applied.changed);
        refinePanel.current?.clear();
        haptic.success();
      }
      setRefineLines(lines);
    } catch (err) {
      setRefineLines([errorInfo(err).message]);
    } finally {
      setRefining(false);
    }
  }

  function undoRefine() {
    if (!undoRows) return;
    setRows(undoRows);
    setUndoRows(null);
    highlight(new Map());
    setRefineLines([da.refine.undone]);
  }

  async function save() {
    const body = entriesFrom(rows, {
      date,
      meal,
      aiRequestId: result.aiRequestId,
      logSource,
      perItem: grouped ? { today: localDateString() } : null,
      placeId,
    });
    if (!body) return setError(da.review.nothingToSave);
    setError(null);
    setBusy(true);
    try {
      await api.saveEntries(body);
      haptic.success();
      // Beta "offline": a review that came from the queue is done now.
      void offlineQueue()
        .removeByAiRequestId(result.aiRequestId)
        .catch(() => undefined);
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
        <View style={large ? styles.saveStack : styles.saveRow} testID="save-row">
          {/* DESIGN-APP.md: the meal is a native menu button right next to "Gem i dagbogen". */}
          {grouped ? null : <MealPicker value={meal} onChange={onMealChange} disabled={busy} />}
          <Button
            label={busy ? da.review.saving : da.review.save}
            icon="check"
            onPress={() => void save()}
            busy={busy}
            disabled={savable === 0}
            {...(large ? {} : { style: styles.flex })}
          />
        </View>
      </>
    ) : undefined;

  // One inset-grouped section per day/meal (beta multiMeal), otherwise one section.
  const sections: { group: ReviewGroup | null; rows: ReviewRow[] }[] = [];
  if (grouped) {
    for (const { row, header: group } of groupRows(rows, meal, dayLabel)) {
      if (group || sections.length === 0) sections.push({ group, rows: [] });
      sections[sections.length - 1]?.rows.push(row);
    }
  } else {
    sections.push({ group: null, rows });
  }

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
              <View style={styles.emptyActions}>
                <Button
                  label={da.review.tryAgain}
                  icon="refresh"
                  variant="secondary"
                  onPress={onRetry}
                />
                {onClose ? (
                  <Button
                    label={da.common.close}
                    variant="quiet"
                    align="center"
                    onPress={onClose}
                  />
                ) : null}
              </View>
            }
          />
        ) : (
          <>
            <RefineStatus lines={refineLines} onUndo={undoRows ? undoRefine : null} />
            {sections.map(({ group, rows: sectionRows }, i) => (
              <ListGroup
                key={group?.id ?? `section-${i}`}
                {...(group ? { title: group.label, testID: 'review-group' } : {})}
                right={
                  group ? (
                    <View style={styles.groupActions}>
                      <Button
                        label={da.multiMeal.day}
                        icon="calendar"
                        variant="quiet"
                        accessibilityLabel={`${da.multiMeal.moveLabel(group.label)}: ${da.multiMeal.day}`}
                        onPress={() => moveGroupTo(group, 'day')}
                      />
                      <Button
                        label={da.review.meal}
                        icon="move"
                        variant="quiet"
                        accessibilityLabel={`${da.multiMeal.moveLabel(group.label)}: ${da.review.meal}`}
                        onPress={() => moveGroupTo(group, 'meal')}
                      />
                    </View>
                  ) : undefined
                }
              >
                {sectionRows.map((row) => (
                  <ReviewLine
                    key={row.key}
                    row={row}
                    open={open[row.key] ?? 'none'}
                    units={row.candidate ? units[row.candidate.foodId] : undefined}
                    sourcesOn={sourcesOn}
                    changed={changed.get(row.key) ?? null}
                    onToggle={(panel) => void toggle(row, panel)}
                    onChoose={(alt) => choose(row, alt)}
                    onAmount={(a) => setAmount(row, a)}
                    onDelete={() => remove(row)}
                    onSearch={() => pick(row.key)}
                  />
                ))}
              </ListGroup>
            ))}
          </>
        )}

        <Button
          label={da.aiLog.review.addManual}
          icon="plus"
          variant="quiet"
          onPress={() => pick('new')}
        />

        {refineOn && rows.length > 0 ? (
          <RefinePanel ref={refinePanel} busy={refining} onRefine={(s) => void refineWith(s)} />
        ) : null}

        {rows.length > 0 ? (
          <>
            {unmatched > 0 ? (
              <T variant="caption" tone="muted">
                {da.review.unmatched(unmatched)}
              </T>
            ) : null}
            {error ? <Alert>{error}</Alert> : null}
            <Button
              label={da.log.startOver}
              icon="refresh"
              variant="secondary"
              onPress={() => confirmDiscard(onRetry)}
              disabled={busy}
            />
          </>
        ) : null}
        <T variant="caption" tone="muted" testID="review-footnote">
          {da.review.footnote}
        </T>
      </View>
    </Screen>
  );
}

/**
 * The one "Kassér listen?" dialog: "Start forfra", back, swipe-down and leaving the sheet
 * while the list is unsaved all ask here, so one tap never throws the AI's work away.
 * "Fortsæt" keeps the list; the destructive "Kassér" runs `onDiscard`.
 */
export function confirmDiscard(onDiscard: () => void): void {
  haptic.warning();
  RNAlert.alert(da.log.discardTitle, da.log.discardMessage, [
    { text: da.log.keepEditing, style: 'cancel' },
    { text: da.log.discard, style: 'destructive', onPress: onDiscard },
  ]);
}

/**
 * One item as an inset-grouped list row: the food's name (tap = other suggestions) with the
 * kcal trailing, the amount as a secondary button (tap = "Ret mængde"), "Er det rigtigt?"
 * with an orange symbol for uncertain items, and a red mark for an item without a match.
 */
function ReviewLine({
  row,
  open,
  units,
  sourcesOn,
  changed,
  onToggle,
  onChoose,
  onAmount,
  onDelete,
  onSearch,
}: {
  row: ReviewRow;
  open: Open;
  units: PortionUnit[] | undefined;
  sourcesOn: boolean;
  changed: RefineChangeKind | null;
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
    <View
      style={[
        styles.row,
        changed ? { backgroundColor: colors.accentSoft } : null,
        !c ? { backgroundColor: colors.dangerSoft } : null,
      ]}
      testID={changed ? `changed-${changed}` : !c ? 'no-match-row' : undefined}
    >
      {/* A no-match row has a red bar on its leading edge, like a flagged mail. */}
      {!c ? <View style={[styles.flag, { backgroundColor: colors.danger }]} /> : null}
      {changed ? (
        <T variant="footnote" tone="accent" style={styles.bold}>
          {CHANGED_LABEL[changed]}
        </T>
      ) : null}
      <View style={styles.lineHead}>
        {c ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={da.aiLog.review.showAlternatives(c.name)}
            accessibilityState={{ expanded: open === 'alternatives' }}
            onPress={() => onToggle('alternatives')}
            style={({ pressed }) => [styles.nameButton, pressed && { opacity: 0.6 }]}
          >
            <T variant="body" style={styles.flexShrink} numberOfLines={3}>
              {c.name}
            </T>
            <Icon
              name={open === 'alternatives' ? 'chevronDown' : 'chevronRight'}
              size={13}
              color={colors.inkFaint}
              weight="semibold"
            />
          </Pressable>
        ) : (
          <View style={styles.nameButton}>
            <Icon name="alert" size={17} color={colors.danger} />
            <View style={styles.flexShrink}>
              <T variant="body">{row.aiName}</T>
              <T variant="footnote" tone="danger" style={styles.bold}>
                {da.review.noMatch}
              </T>
            </View>
          </View>
        )}
        {nutrition ? (
          <View style={styles.trailing}>
            <T variant="body" style={styles.tabular}>
              {`${formatDa(nutrition.kcal, 0)} ${da.units.kcal}`}
            </T>
            <T variant="caption" tone="muted" style={styles.tabular}>
              {`${formatDa(nutrition.protein)} ${da.units.g} ${da.review.protein}`}
            </T>
          </View>
        ) : null}
      </View>

      <View style={styles.metaRow}>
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
            style={({ pressed }) => [
              styles.amountButton,
              {
                backgroundColor: open === 'amount' ? colors.accentSoft : colors.surfaceSunken,
              },
              pressed && { opacity: 0.7 },
            ]}
          >
            <T variant="footnote" tone="accent" style={styles.bold} testID="amount">
              {amountLabel(row.amount, c?.category)}
            </T>
            <Icon name={open === 'amount' ? 'check' : 'pencil'} size={13} color={colors.accent} />
          </Pressable>
        ) : (
          <T variant="footnote" tone="muted" testID="amount">
            {amountLabel(row.amount)}
          </T>
        )}
        {row.needsReview && c ? (
          <View style={styles.badge} testID="needs-review">
            <Icon name="question" size={15} color={colors.warning} />
            <T variant="footnote" tone="muted">
              {da.review.needsReview}
            </T>
          </View>
        ) : null}
        <View style={styles.flex} />
        {c && sourcesOn ? <SourceInfo foodId={c.foodId} name={c.name} aiFound /> : null}
        <IconButton
          icon="trash"
          label={da.review.deleteLabel(name)}
          tone="muted"
          size={36}
          onPress={onDelete}
        />
      </View>
      {c ? (
        <T variant="caption" tone="faint">
          {sourceLabel(c)}
        </T>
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
          <T variant="small" tone="muted">
            {da.aiLog.amount.loadingUnits}
          </T>
        )
      ) : null}

      {showAlternatives ? (
        <View style={styles.alts}>
          {row.alternatives.length ? (
            <>
              <T variant="footnote" tone="muted">
                {da.aiLog.review.alternatives}
              </T>
              <View style={[styles.altList, { backgroundColor: colors.surface }]}>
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
    </View>
  );
}

function sourceLabel(c: FoodCandidate): string {
  return c.source === 'off' ? 'Open Food Facts' : c.source === 'fcdb' ? da.review.source : '';
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: font(600),
  flexShrink: { flexShrink: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  list: { gap: SPACE.l },
  groupActions: { flexDirection: 'row', gap: SPACE.s },
  row: {
    paddingHorizontal: SPACE.l,
    paddingVertical: SPACE.m,
    gap: SPACE.xs,
  },
  flag: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  lineHead: { flexDirection: 'row', gap: SPACE.m, alignItems: 'flex-start' },
  nameButton: {
    flex: 1,
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  trailing: { alignItems: 'flex-end', paddingTop: 10 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACE.s,
  },
  amountButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 12,
    borderRadius: RADIUS.pill,
  },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  alts: { gap: SPACE.s, paddingTop: SPACE.s },
  altList: { borderRadius: RADIUS.control, overflow: 'hidden' },
  alt: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    paddingHorizontal: SPACE.m,
    paddingVertical: SPACE.s,
  },
  total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  saveRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.m },
  saveStack: { gap: SPACE.m },
  emptyActions: { alignSelf: 'stretch', gap: SPACE.s },
});
