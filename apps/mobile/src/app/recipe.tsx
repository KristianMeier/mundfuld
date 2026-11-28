import {
  type FoodCandidate,
  type PortionUnit,
  RECIPE_TEXT_MAX,
  type RecipeParseResult,
  SAVED_MEAL_NAME_MAX,
  hasBetaFeature,
} from '@mundfuld/shared';
import { type Href, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '@/components/icon';
import {
  Alert,
  Button,
  EmptyState,
  Header,
  IconButton,
  ListGroup,
  ListRow,
  Loading,
  Screen,
  Stepper,
  T,
  TextField,
} from '@/components/ui';
import { da } from '@/i18n/da';
import { AmountEditor } from '@/log/amount-editor';
import {
  matchedRows,
  parseServings,
  recipeRows,
  recipeTotals,
  stepServings,
} from '@/lib/beta-ui';
import { formatDa } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import {
  type Amount,
  type ReviewRow,
  amountLabel,
  chooseAlternative,
  rowNutrition,
  skippedLabel,
} from '@/lib/review';
import { useSession } from '@/lib/session';
import { MIN_TOUCH, SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const t = da.recipes;
type Open = 'none' | 'alternatives' | 'amount';

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : da.common.genericError;
}

/**
 * Beta "recipes" (TODO 8.7), "Tilføj opskrift" from the Søg tab's saved meals: paste a recipe
 * → Claude finds the ingredients and amounts (never nutrition) → review: name, servings −/+,
 * alternatives, amounts, delete → "Gem som måltid" saves ONE serving (the server divides the
 * grams and computes the nutrition from the foods).
 */
export default function RecipeScreen() {
  const { api } = useSession();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState<RecipeParseResult | null>(null);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [open, setOpen] = useState<Record<string, Open>>({});
  const [units, setUnits] = useState<Record<string, PortionUnit[]>>({});
  const [name, setName] = useState('');
  const [servingsText, setServingsText] = useState('4');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedName, setSavedName] = useState<string | null>(null);
  const loadingUnits = useRef(new Set<string>());

  useEffect(() => {
    api
      .getProfile()
      .then((p) => setEnabled(hasBetaFeature(p, 'recipes')))
      .catch(() => setEnabled(false));
  }, [api]);

  const servings = parseServings(servingsText);
  const { total, perServing } = recipeTotals(rows, servings);
  const savable = matchedRows(rows);
  const unmatched = rows.length - savable.length;

  async function find() {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > RECIPE_TEXT_MAX) return setError(t.textRequired);
    setBusy(true);
    setError(null);
    try {
      const res = await api.parseRecipe(trimmed);
      setResult(res);
      setRows(recipeRows(res));
      setOpen({});
      setName((res.title ?? '').slice(0, SAVED_MEAL_NAME_MAX));
      setServingsText(String(res.servings));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  /** Back to the text (kept); the next "Find" is a new AI request. */
  function edit() {
    setResult(null);
    setRows([]);
    setError(null);
  }

  function startOver() {
    edit();
    setText('');
    setName('');
    setSavedName(null);
  }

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
      setError(messageOf(err));
    } finally {
      loadingUnits.current.delete(id);
    }
  }

  function choose(row: ReviewRow, alt: FoodCandidate) {
    update(row.key, (r) => chooseAlternative(r, alt));
    setOpen((o) => ({ ...o, [row.key]: 'none' }));
  }

  function setAmount(row: ReviewRow, amount: Amount | null) {
    if (amount) update(row.key, (r) => ({ ...r, amount }));
  }

  async function save() {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > SAVED_MEAL_NAME_MAX) return setError(t.nameRequired);
    if (servings === null) return setError(t.servingsInvalid);
    if (savable.length === 0) return setError(t.allRemoved);
    setBusy(true);
    setError(null);
    try {
      const meal = await api.saveRecipe({
        name: trimmed,
        servings,
        items: savable.map((r) => ({ foodId: r.candidate.foodId, grams: r.amount.grams })),
      });
      haptic.success();
      setSavedName(meal.name);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  const header = <Header title={t.title} />;

  if (enabled === null) {
    return (
      <>
        {header}
        <Screen>
          <Loading label={da.common.loading} />
        </Screen>
      </>
    );
  }

  if (!enabled) {
    return (
      <>
        {header}
        <Screen>
          <EmptyState
            icon="recipe"
            text={t.off}
            action={
              <Button
                label={t.toSettings}
                variant="secondary"
                align="center"
                onPress={() => {
                  router.back();
                  router.navigate('/settings' as Href);
                }}
              />
            }
          />
        </Screen>
      </>
    );
  }

  if (savedName) {
    return (
      <>
        {header}
        <Screen>
          <EmptyState
            icon="checkCircle"
            text={t.saved(savedName)}
            action={
              <View style={styles.actions}>
                <Button label={t.toSearch} align="center" onPress={() => router.back()} />
                <Button
                  label={t.another}
                  variant="quiet"
                  align="center"
                  onPress={startOver}
                  testID="another"
                />
              </View>
            }
          />
        </Screen>
      </>
    );
  }

  if (!result) {
    return (
      <>
        {header}
        <Screen
          gap={SPACE.xl}
          footer={
            <Button
              label={busy ? t.finding : t.find}
              icon="sparkles"
              busy={busy}
              onPress={() => void find()}
              testID="find"
            />
          }
        >
          <T variant="small" tone="muted">
            {t.intro}
          </T>
          <TextField
            label={t.textLabel}
            placeholder={t.textPlaceholder}
            hint={t.textHint}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={RECIPE_TEXT_MAX}
            autoFocus
            testID="recipe-text"
          />
          {error ? <Alert>{error}</Alert> : null}
        </Screen>
      </>
    );
  }

  if (result.items.length === 0) {
    return (
      <>
        {header}
        <Screen>
          <EmptyState
            icon="search"
            title={t.noIngredientsTitle}
            text={
              result.noRecipeReason ??
              (result.skipped.length ? result.skipped.map(skippedLabel).join('\n') : t.allRemoved)
            }
            action={<Button label={t.tryAgain} icon="pencil" onPress={edit} />}
          />
        </Screen>
      </>
    );
  }

  return (
    <>
      {header}
      <Screen
        gap={SPACE.xxl}
        footer={
          <>
            {perServing ? (
              <View style={styles.total} testID="per-serving">
                <T variant="bodyStrong">{t.perServing}</T>
                <T variant="bodyStrong" style={styles.tabular}>
                  {`${formatDa(perServing.kcal, 0)} ${da.units.kcal}`}
                  <T variant="small" tone="muted">
                    {` · ${formatDa(perServing.protein)} ${da.units.g} ${da.review.protein}`}
                  </T>
                </T>
              </View>
            ) : null}
            <Button
              label={busy ? t.saving : t.save}
              icon="bookmark"
              busy={busy}
              disabled={savable.length === 0}
              onPress={() => void save()}
              testID="save-recipe"
            />
          </>
        }
      >
        <T variant="small" tone="muted">
          {t.reviewIntro}
        </T>
        {result.note ? (
          <Alert tone="info" title={da.aiLog.review.aiNote}>
            {result.note}
          </Alert>
        ) : null}
        {result.skipped.length ? (
          <Alert>{result.skipped.map(skippedLabel).join('\n')}</Alert>
        ) : null}

        <TextField
          label={t.nameLabel}
          placeholder={t.namePlaceholder}
          value={name}
          onChangeText={setName}
          maxLength={SAVED_MEAL_NAME_MAX}
          testID="recipe-name"
        />
        <View style={styles.field}>
          <T variant="footnote" tone="muted" style={styles.inset}>
            {t.servingsLabel}
          </T>
          <Stepper
            value={servingsText}
            onChangeText={setServingsText}
            onLess={() => setServingsText((s) => stepServings(s, -1))}
            onMore={() => setServingsText((s) => stepServings(s, 1))}
            lessLabel={t.fewer}
            moreLabel={t.more}
            inputLabel={t.servingsLabel}
            invalid={servings === null}
            testID="servings"
          />
          {servings === null ? (
            <T variant="footnote" tone="danger" style={styles.inset}>
              {t.servingsInvalid}
            </T>
          ) : !result.servingsStated ? (
            <T variant="footnote" tone="muted" style={styles.inset}>
              {t.servingsGuessed}
            </T>
          ) : null}
        </View>

        {rows.length === 0 ? (
          <EmptyState
            icon="utensils"
            text={t.allRemoved}
            action={<Button label={t.tryAgain} icon="pencil" variant="secondary" onPress={edit} />}
          />
        ) : (
          <ListGroup
            title={t.ingredients}
            footer={
              unmatched > 0
                ? t.unmatched(unmatched)
                : t.wholeRecipe(formatDa(total.kcal, 0))
            }
          >
            {rows.map((row) => (
              <IngredientRow
                key={row.key}
                row={row}
                open={open[row.key] ?? 'none'}
                units={row.candidate ? units[row.candidate.foodId] : undefined}
                onToggle={(panel) => void toggle(row, panel)}
                onChoose={(alt) => choose(row, alt)}
                onAmount={(a) => setAmount(row, a)}
                onDelete={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}
              />
            ))}
          </ListGroup>
        )}

        {error ? <Alert>{error}</Alert> : null}
        <Button label={t.tryAgain} icon="pencil" variant="secondary" disabled={busy} onPress={edit} />
      </Screen>
    </>
  );
}

function IngredientRow({
  row,
  open,
  units,
  onToggle,
  onChoose,
  onAmount,
  onDelete,
}: {
  row: ReviewRow;
  open: Open;
  units: PortionUnit[] | undefined;
  onToggle: (panel: Exclude<Open, 'none'>) => void;
  onChoose: (alt: FoodCandidate) => void;
  onAmount: (a: Amount | null) => void;
  onDelete: () => void;
}) {
  const { colors } = useTheme();
  const c = row.candidate;
  const name = c?.name ?? row.aiName;
  const nutrition = rowNutrition(row);
  const showAlternatives = open === 'alternatives' || !c;
  return (
    <View style={styles.row} testID="recipe-row">
      <View style={styles.rowHead}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={c ? da.aiLog.review.showAlternatives(c.name) : row.aiName}
          accessibilityState={{ expanded: showAlternatives }}
          disabled={!c}
          onPress={() => onToggle('alternatives')}
          style={({ pressed }) => [styles.flex, pressed && styles.pressed]}
        >
          <T variant="body" numberOfLines={2}>
            {name}
          </T>
          {c ? (
            row.needsReview ? (
              <View style={styles.badge}>
                <Icon name="question" size={14} color={colors.warning} />
                <T variant="footnote" tone="muted">
                  {da.review.needsReview}
                </T>
              </View>
            ) : null
          ) : (
            <T variant="footnote" tone="danger">
              {da.review.noMatch}
            </T>
          )}
        </Pressable>
        <IconButton
          icon="trash"
          label={da.review.deleteLabel(name)}
          tone="muted"
          size={36}
          onPress={onDelete}
        />
      </View>
      <View style={styles.amountRow}>
        {c ? (
          <Button
            label={amountLabel(row.amount)}
            accessibilityLabel={
              open === 'amount'
                ? da.aiLog.review.doneAmountLabel(c.name)
                : da.aiLog.review.editAmountLabel(c.name)
            }
            icon={open === 'amount' ? 'check' : 'pencil'}
            variant="secondary"
            compact
            align="start"
            onPress={() => onToggle('amount')}
            testID="amount"
          />
        ) : (
          <T variant="smallStrong">{amountLabel(row.amount)}</T>
        )}
        {nutrition ? (
          <T variant="footnote" tone="muted" style={styles.tabular}>
            {`${formatDa(nutrition.kcal, 0)} ${da.units.kcal}`}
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
        row.alternatives.length ? (
          <View style={[styles.alts, { borderColor: colors.line }]}>
            <T variant="footnote" tone="muted">
              {da.aiLog.review.alternatives}
            </T>
            {row.alternatives.map((alt) => (
              <ListRow
                key={alt.foodId}
                label={alt.name}
                value={`${formatDa(alt.per100g.kcal, 0)} ${da.units.kcal}`}
                accessibilityLabel={`${alt.name}, ${formatDa(alt.per100g.kcal, 0)} ${da.units.kcal} ${da.aiLog.review.per100}`}
                chevron={false}
                onPress={() => onChoose(alt)}
              />
            ))}
          </View>
        ) : !c ? (
          <T variant="footnote" tone="muted">
            {t.noMatchHint}
          </T>
        ) : null
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  tabular: { fontVariant: ['tabular-nums'] },
  inset: { paddingHorizontal: SPACE.l },
  field: { gap: SPACE.s },
  actions: { gap: SPACE.s, alignItems: 'center' },
  total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  row: { paddingHorizontal: SPACE.l, paddingVertical: SPACE.m, gap: SPACE.s },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACE.s, minHeight: MIN_TOUCH },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.m,
    flexWrap: 'wrap',
  },
  alts: { gap: 2, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: SPACE.s },
});
