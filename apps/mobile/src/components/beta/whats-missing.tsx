import {
  type DiaryDay,
  type ProteinSuggestion,
  type ProteinSuggestions,
  mealForTime,
} from '@mundfuld/shared';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { IconButton, ListGroup, ListRow } from '@/components/ui';
import { da } from '@/i18n/da';
import { suggestionLine, suggestionsText } from '@/lib/beta-ui';
import { localDateString } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { useSession } from '@/lib/session';

const t = da.whatsMissing;

/**
 * Beta "whatsMissing" (TODO 8.10) in the diary: "Hvad mangler jeg i dag?" as a collapsed
 * section. Opened, it asks the server (GET /api/suggestions/protein – FCDB foods and
 * favourites with much protein per kcal that fit the kcal left; no Claude call). "Tilføj"
 * logs the suggested amount (logSource 'search'); nutrition is computed on the server.
 */
export function WhatsMissing({
  date,
  day,
  onAdded,
  onError,
}: {
  date: string;
  /** The loaded day: when it changes (something was logged), open suggestions reload. */
  day: DiaryDay;
  onAdded: (message: string) => void;
  onError: (message: string) => void;
}) {
  const { api } = useSession();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<ProteinSuggestions | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shown = useRef(date);
  shown.current = date;

  async function load(d: string) {
    setFailed(null);
    try {
      const res = await api.getProteinSuggestions(d);
      if (d === shown.current) setData(res);
    } catch (err) {
      if (d === shown.current) setFailed(err instanceof Error ? err.message : da.common.genericError);
    }
  }

  // Another day: forget the old suggestions. Same day, new entries: reload when open.
  useEffect(() => {
    setData(null);
  }, [date]);
  useEffect(() => {
    if (open) void load(date);
  }, [day, open]);

  function toggle() {
    haptic.selection();
    setOpen((o) => !o);
  }

  async function add(s: ProteinSuggestion) {
    setBusy(true);
    try {
      await api.saveEntries({
        date,
        meal: date === localDateString() ? mealForTime(new Date()) : 'snack',
        items: [{ foodId: s.food.id, grams: s.grams, logSource: 'search' }],
      });
      haptic.success();
      onAdded(t.added(s.food.name));
    } catch (err) {
      onError(err instanceof Error ? err.message : da.common.genericError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ListGroup title={t.title} testID="whats-missing" footer={open && data ? t.source : undefined}>
      <ListRow
        icon="target"
        label={open ? t.hide : t.show}
        accessibilityLabel={open ? t.hide : t.show}
        onPress={toggle}
        chevron={false}
        testID="whats-missing-toggle"
      />
      {open && !data && !failed ? (
        <ListRow label={t.loading} right={<ActivityIndicator />} />
      ) : null}
      {open && failed ? <ListRow label={failed} /> : null}
      {open && data ? <ListRow label={suggestionsText(data)} testID="whats-missing-text" /> : null}
      {open && data
        ? data.suggestions.map((s) => (
            <ListRow
              key={s.food.id}
              label={s.food.name}
              sublabel={suggestionLine(s)}
              testID="whats-missing-item"
              right={
                <IconButton
                  icon="plusCircle"
                  label={t.add(s.food.name)}
                  size={40}
                  disabled={busy}
                  onPress={() => void add(s)}
                />
              }
            />
          ))
        : null}
    </ListGroup>
  );
}
