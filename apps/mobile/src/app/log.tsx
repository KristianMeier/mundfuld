import {
  MEAL_ORDER,
  type Meal,
  PARSE_TEXT_MAX,
  type ParseResult,
  mealForTime,
} from '@mundfuld/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Alert, Body, Button, Card, Screen, TextField, Title } from '@/components/ui';
import { da } from '@/i18n/da';
import { formatDa, localDateString, localTimeString } from '@/lib/format';
import {
  type ReviewRow,
  amountLabel,
  entriesFrom,
  reviewTotals,
  rowsFrom,
  skippedLabel,
  unmatchedCount,
} from '@/lib/review';
import { useSession } from '@/lib/session';
import { MIN_TOUCH, RADIUS } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/**
 * "Skriv" AI logging (SPEC.md F4/F5): text → POST /api/log/parse → review → POST
 * /api/diary/entries with aiRequestId and logSource 'text'. Voice, photo, search and amount
 * editing follow in M11 step 3.
 */
/** Back to the diary; also works when /log was opened directly (deep link, tests). */
function goToDiary() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function LogScreen() {
  const { api } = useSession();
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [meal, setMeal] = useState<Meal>(() => mealForTime(new Date()));

  async function find() {
    const trimmed = text.trim();
    if (!trimmed) return setError(da.log.empty);
    if (trimmed.length > PARSE_TEXT_MAX) return setError(da.log.tooLong);
    setError(null);
    setBusy(true);
    try {
      const now = new Date();
      const res = await api.parseText({ text: trimmed, meal, localTime: localTimeString(now) });
      setResult(res);
      setRows(rowsFrom(res));
    } catch (err) {
      setError(err instanceof Error ? err.message : da.common.genericError);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!result) return;
    const body = entriesFrom(rows, {
      date: localDateString(),
      meal,
      aiRequestId: result.aiRequestId,
    });
    if (!body) return setError(da.review.nothingToSave);
    setError(null);
    setBusy(true);
    try {
      await api.saveEntries(body);
      goToDiary();
    } catch (err) {
      setError(err instanceof Error ? err.message : da.common.genericError);
      setBusy(false);
    }
  }

  function startOver() {
    setResult(null);
    setRows([]);
    setError(null);
  }

  if (!result) {
    return (
      <Screen>
        <Button label={`← ${da.log.back}`} variant="secondary" onPress={() => goToDiary()} />
        <Title>{da.log.title}</Title>
        <TextField
          label={da.log.textLabel}
          hint={da.log.textHint}
          placeholder={da.log.textPlaceholder}
          value={text}
          onChangeText={setText}
          multiline
          maxLength={PARSE_TEXT_MAX}
          style={styles.textarea}
          testID="log-text"
        />
        <MealPicker value={meal} onChange={setMeal} />
        {busy ? <Body muted>{da.log.working}</Body> : null}
        {error ? <Alert>{error}</Alert> : null}
        <Button label={da.log.submit} onPress={find} busy={busy} />
      </Screen>
    );
  }

  const totals = reviewTotals(rows);
  const unmatched = unmatchedCount(rows);

  return (
    <Screen>
      <Title>{da.review.title}</Title>
      <Body muted>{da.review.intro}</Body>
      {result.noFoodReason || rows.length === 0 ? (
        <Card>
          <Text style={[styles.cardTitle, { color: colors.ink }]}>{da.review.noItemsTitle}</Text>
          <Body>{result.noFoodReason ?? da.review.noItems}</Body>
        </Card>
      ) : null}
      {result.skipped.map((s, i) => (
        <Alert key={`skipped-${i}`}>{skippedLabel(s)}</Alert>
      ))}
      {rows.map((row) => (
        <ReviewLine
          key={row.key}
          row={row}
          onDelete={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}
        />
      ))}
      {unmatched > 0 ? <Body muted>{da.review.unmatched(unmatched)}</Body> : null}
      {rows.length > 0 ? (
        <Body>{`${da.review.total}: ${formatDa(totals.kcal, 0)} ${da.units.kcal} · ${formatDa(totals.protein)} ${da.units.g} ${da.review.protein}`}</Body>
      ) : null}
      <MealPicker value={meal} onChange={setMeal} />
      {error ? <Alert>{error}</Alert> : null}
      <Button label={busy ? da.review.saving : da.review.save} onPress={save} busy={busy} />
      <Button label={da.review.tryAgain} variant="secondary" onPress={startOver} disabled={busy} />
    </Screen>
  );
}

function ReviewLine({ row, onDelete }: { row: ReviewRow; onDelete: () => void }) {
  const { colors } = useTheme();
  const { item } = row;
  const name = item.match?.name ?? item.aiName;
  return (
    <Card>
      <View style={styles.lineHead}>
        <View style={styles.flex}>
          <Text style={[styles.cardTitle, { color: colors.ink }]}>{name}</Text>
          <Text style={{ color: colors.inkMuted }}>{amountLabel(item.quantity)}</Text>
          {item.match ? (
            <Text style={{ color: colors.inkMuted }}>
              {`${formatDa(item.match.computed.kcal, 0)} ${da.units.kcal} · ${da.review.source}`}
            </Text>
          ) : (
            <Text style={{ color: colors.danger }}>{da.review.noMatch}</Text>
          )}
          {item.match && item.needsReview ? (
            <Text style={{ color: colors.accent, fontWeight: '600' }}>{da.review.needsReview}</Text>
          ) : null}
        </View>
        <Button
          label={da.review.delete}
          accessibilityLabel={da.review.deleteLabel(name)}
          variant="secondary"
          onPress={onDelete}
        />
      </View>
    </Card>
  );
}

function MealPicker({ value, onChange }: { value: Meal; onChange: (m: Meal) => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.meals} accessibilityRole="radiogroup" accessibilityLabel={da.review.meal}>
      <Text style={[styles.label, { color: colors.ink }]}>{da.review.meal}</Text>
      <View style={styles.chips}>
        {MEAL_ORDER.map((m) => {
          const selected = m === value;
          return (
            <Pressable
              key={m}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange(m)}
              style={[
                styles.chip,
                {
                  borderColor: selected ? colors.accent : colors.line,
                  backgroundColor: selected ? colors.accent : colors.surfaceRaised,
                },
              ]}
            >
              <Text style={{ color: selected ? colors.accentInk : colors.ink, fontWeight: '600' }}>
                {da.diary.meals[m]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  textarea: { minHeight: 120, paddingTop: 12, textAlignVertical: 'top' },
  cardTitle: { fontSize: 17, fontWeight: '700' },
  lineHead: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  meals: { gap: 8 },
  label: { fontSize: 14, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: RADIUS,
    justifyContent: 'center',
  },
});
