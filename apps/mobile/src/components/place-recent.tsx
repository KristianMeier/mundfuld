import { type FoodSummary, type Place, hasCompleteNutrition } from '@mundfuld/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { da } from '@/i18n/da';
import { showActions } from '@/lib/action-menu';
import { useBetaFlags } from '@/lib/beta-flags';
import { formatDa } from '@/lib/format';
import { placeStore } from '@/lib/place-store';
import { useSession } from '@/lib/session';
import { ListGroup, ListRow } from './ui';

const t = da.canteen;

/**
 * Beta "canteen" in the search's empty state: "Seneste fra <sted>" – the foods last logged at
 * the chosen place (GET /api/foods/recent?placeId=, the first `fromPlace` items), with "Vis
 * seneste fra" to pick another place or "Alle steder". Starts with the place chosen on the
 * photo tab, if any. Renders nothing without the beta switch or without saved places.
 */
export function PlaceRecent({ onChoose }: { onChoose: (item: FoodSummary) => void }) {
  const { api } = useSession();
  const on = useBetaFlags().has('canteen');
  const active = useSyncExternalStore(placeStore.subscribe, placeStore.get).placeId;
  const [places, setPlaces] = useState<Place[]>([]);
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const [items, setItems] = useState<FoodSummary[]>([]);
  const placeId = chosen === undefined ? active : chosen;

  useFocusEffect(
    useCallback(() => {
      if (!on) return;
      let alive = true;
      void (async () => {
        try {
          const list = await api.places();
          if (!alive) return;
          setPlaces(list);
          const id = placeId && list.some((p) => p.id === placeId) ? placeId : null;
          if (!id) return setItems([]);
          const res = await api.recentFoodsAt(id);
          if (alive) setItems(res.items.slice(0, res.fromPlace));
        } catch {
          if (alive) setItems([]); // a beta extra: the normal lists still work
        }
      })();
      return () => {
        alive = false;
      };
    }, [api, on, placeId]),
  );

  if (!on || places.length === 0) return null;
  const place = places.find((p) => p.id === placeId) ?? null;

  function pickPlace() {
    showActions(t.recentFilter, [
      ...places.map((p) => ({ label: p.name, onPress: () => setChosen(p.id) })),
      { label: t.allPlaces, onPress: () => setChosen(null) },
    ]);
  }

  return (
    <ListGroup {...(place ? { title: t.recentAt(place.name) } : {})} testID="place-recent">
      <ListRow
        icon="utensils"
        label={t.recentFilter}
        value={place?.name ?? t.allPlaces}
        accessibilityLabel={`${t.recentFilter}: ${place?.name ?? t.allPlaces}`}
        onPress={pickPlace}
      />
      {place
        ? items.map((item) => (
            <ListRow
              key={item.id}
              label={item.name}
              value={`${item.per100g.kcal !== null ? formatDa(item.per100g.kcal, 0) : '–'} ${da.units.kcal}`}
              disabled={!hasCompleteNutrition(item.per100g)}
              onPress={() => onChoose(item)}
            />
          ))
        : null}
    </ListGroup>
  );
}
