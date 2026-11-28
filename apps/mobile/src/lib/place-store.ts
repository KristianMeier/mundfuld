/**
 * Beta "canteen": the place the user logs at right now, kept in memory only (like the web's
 * PlaceService) – the photo tabs set it, the review saves with it, and search shows "Seneste fra
 * <sted>". Cleared on logout. `canteenOn` is the "Kantine/buffet" toggle, remembered while the
 * app runs.
 */
type State = { placeId: string | null; canteenOn: boolean };

let state: State = { placeId: null, canteenOn: false };
const listeners = new Set<() => void>();

export const placeStore = {
  get: (): State => state,
  set(patch: Partial<State>) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  clear() {
    placeStore.set({ placeId: null, canteenOn: false });
  },
};
