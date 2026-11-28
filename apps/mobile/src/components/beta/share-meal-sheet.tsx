import type { HouseholdMember, Meal } from '@mundfuld/shared';
import { useEffect, useState } from 'react';
import { Sheet } from '@/components/sheet';
import { Alert, Body, Button, CheckRow, Loading, T } from '@/components/ui';
import { da } from '@/i18n/da';
import { haptic } from '@/lib/haptics';
import { useSession } from '@/lib/session';

const t = da.household;

/**
 * "Del" from a meal's ⋯ menu (beta "household"): choose members and send the meal as a
 * suggestion. The server copies my own diary meal – the app sends only date, meal and ids.
 */
export function ShareMealSheet({
  date,
  meal,
  onClose,
  onShared,
}: {
  date: string;
  /** The meal to share; null = closed. */
  meal: Meal | null;
  onClose: () => void;
  onShared: (message: string) => void;
}) {
  const { api } = useSession();
  const [members, setMembers] = useState<HouseholdMember[] | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!meal) return;
    let alive = true;
    setMembers(null);
    setSelected(new Set());
    setError(null);
    api
      .getHousehold()
      .then((h) => {
        if (!alive) return;
        const others = h.household?.members.filter((m) => !m.isMe) ?? [];
        setMembers(others);
        // A pair is the common case: pre-select the only other member.
        if (others.length === 1 && others[0]) setSelected(new Set([others[0].id]));
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setMembers([]);
        setError(err instanceof Error ? err.message : da.common.genericError);
      });
    return () => {
      alive = false;
    };
  }, [api, meal]);

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function send() {
    if (!meal) return;
    const ids = [...selected];
    if (ids.length === 0) return setError(t.shareNone);
    setBusy(true);
    setError(null);
    try {
      await api.shareMeal(date, meal, ids);
      haptic.success();
      const names = (members ?? []).filter((m) => ids.includes(m.id)).map((m) => m.firstName);
      onShared(t.shared(names.join(' og ')));
    } catch (err) {
      setError(err instanceof Error ? err.message : da.common.genericError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={meal !== null}
      title={meal ? t.shareTitle(da.diary.meals[meal]) : ''}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <Body muted>{t.shareText2}</Body>
      {members === null ? (
        <Loading label={t.loading} />
      ) : members.length === 0 ? (
        error ? null : <T variant="small">{t.alone}</T>
      ) : (
        <>
          <T variant="footnote" tone="muted">
            {t.shareWith}
          </T>
          {members.map((m) => (
            <CheckRow
              key={m.id}
              label={m.firstName}
              checked={selected.has(m.id)}
              onChange={() => toggle(m.id)}
            />
          ))}
        </>
      )}
      {error ? <Alert>{error}</Alert> : null}
      {members && members.length > 0 ? (
        <Button label={t.shareSend} icon="share" busy={busy} onPress={() => void send()} />
      ) : null}
    </Sheet>
  );
}
