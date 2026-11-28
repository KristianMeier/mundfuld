import { PLACE_NAME_MAX, type Place } from '@mundfuld/shared';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { Sheet } from '@/components/sheet';
import { Alert, Button, ListGroup, ListRow, TextField } from '@/components/ui';
import { da } from '@/i18n/da';
import { showActions } from '@/lib/action-menu';
import { haptic } from '@/lib/haptics';
import { placeStore } from '@/lib/place-store';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { errorInfo } from './parts';

const t = da.canteen;

export function useCanteenState() {
  return useSyncExternalStore(placeStore.subscribe, placeStore.get);
}

/**
 * Beta "canteen" (TODO 8.8) on the Foto and Foto + tale tabs: the "Kantine/buffet" toggle
 * (multipart canteen=true) and, while it is on, the place the entries are saved with
 * (choose, "Gem nyt sted", delete). The most recently used place is chosen when the toggle is
 * switched on, as on web.
 */
export function CanteenControls({ disabled }: { disabled?: boolean }) {
  const { api } = useSession();
  const { colors } = useTheme();
  const { canteenOn, placeId } = useCanteenState();
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await api.places();
      setPlaces(list);
      return list;
    } catch (err) {
      setError(errorInfo(err).message);
      return null;
    }
  }, [api]);

  useEffect(() => {
    if (canteenOn && places === null) void load();
  }, [canteenOn, places, load]);

  async function toggle(on: boolean) {
    haptic.selection();
    setStatus(null);
    placeStore.set({ canteenOn: on });
    if (!on) return;
    const list = places ?? (await load());
    if (!placeStore.get().placeId && list?.[0]) placeStore.set({ placeId: list[0].id });
  }

  const current = places?.find((p) => p.id === placeId) ?? null;

  function choosePlace() {
    showActions(t.place, [
      ...(places ?? []).map((p) => ({
        label: p.name,
        onPress: () => placeStore.set({ placeId: p.id }),
      })),
      { label: t.noPlace, onPress: () => placeStore.set({ placeId: null }) },
      {
        label: t.newPlace,
        onPress: () => {
          setName('');
          setNameError(null);
          setNewOpen(true);
        },
      },
      ...(current
        ? [
            {
              label: t.deletePlace(current.name),
              destructive: true,
              onPress: () => void remove(current),
            },
          ]
        : []),
    ]);
  }

  async function savePlace() {
    const trimmed = name.trim();
    if (!trimmed) return setNameError(t.emptyName);
    setSaving(true);
    setNameError(null);
    try {
      const place = await api.createPlace(trimmed);
      setPlaces((list) => [place, ...(list ?? []).filter((p) => p.id !== place.id)]);
      placeStore.set({ placeId: place.id });
      setStatus(t.saved(place.name));
      setNewOpen(false);
    } catch (err) {
      setNameError(errorInfo(err).message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(place: Place) {
    haptic.warning();
    try {
      await api.deletePlace(place.id);
      setPlaces((list) => (list ?? []).filter((p) => p.id !== place.id));
      if (placeStore.get().placeId === place.id) placeStore.set({ placeId: null });
      setStatus(t.deleted(place.name));
    } catch (err) {
      setError(errorInfo(err).message);
    }
  }

  return (
    <View style={styles.wrap}>
      <ListGroup footer={canteenOn ? t.placeHint : t.toggleHint}>
        <ListRow
          icon="utensils"
          label={t.toggle}
          right={
            <Switch
              accessibilityLabel={t.toggle}
              accessibilityHint={t.toggleHint}
              accessibilityRole="switch"
              accessibilityState={{ checked: canteenOn, disabled: !!disabled }}
              value={canteenOn}
              disabled={disabled}
              onValueChange={(v) => void toggle(v)}
              trackColor={{ true: colors.accent, false: colors.surfaceSunken }}
              testID="canteen-toggle"
            />
          }
        />
        {canteenOn ? (
          <ListRow
            icon="target"
            label={t.place}
            value={current?.name ?? t.noPlace}
            accessibilityLabel={`${t.place}: ${current?.name ?? t.noPlace}`}
            onPress={choosePlace}
            disabled={disabled || places === null}
            testID="canteen-place"
          />
        ) : null}
      </ListGroup>
      {status ? (
        <Alert tone="success" testID="canteen-status">
          {status}
        </Alert>
      ) : null}
      {error ? <Alert>{error}</Alert> : null}
      <Sheet visible={newOpen} title={t.newPlace} onClose={() => !saving && setNewOpen(false)}>
        <TextField
          label={t.newPlaceLabel}
          placeholder={t.newPlacePlaceholder}
          value={name}
          onChangeText={setName}
          maxLength={PLACE_NAME_MAX}
          error={nameError}
          autoFocus
          onSubmitEditing={() => void savePlace()}
          testID="place-name"
        />
        <Button label={t.savePlace} icon="check" busy={saving} onPress={() => void savePlace()} />
        <Button
          label={t.cancel}
          variant="quiet"
          align="center"
          disabled={saving}
          onPress={() => setNewOpen(false)}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: SPACE.m } });
