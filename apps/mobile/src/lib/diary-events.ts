import type { DiaryEntry, NewEntriesInput } from '@mundfuld/shared';
import type { ApiClient } from './api';

/**
 * Small hand-offs from other screens to the diary, read when it comes back into view:
 * - entries just saved (review, search, barcode, copy, household) → the rows highlight briefly
 *   (DESIGN-APP.md "Review": "the new rows highlight briefly in the diary");
 * - an entry deleted in the "Ret mængde" sheet → the diary offers "Fortryd".
 * Only in memory; cleared on logout.
 */

let newIds = new Set<string>();
let deleted: DiaryEntry | null = null;

export const diaryEvents = {
  /** Entries that were just created anywhere in the app. */
  saved(entries: readonly { id: string }[]): void {
    for (const e of entries) newIds.add(e.id);
  },
  /** The ids saved since the last call (each id is handed out once). */
  takeSaved(): Set<string> {
    const out = newIds;
    newIds = new Set();
    return out;
  },
  /** The entry sheet deleted this entry; the diary shows "Fortryd". */
  deleted(entry: DiaryEntry): void {
    deleted = entry;
  },
  takeDeleted(): DiaryEntry | null {
    const out = deleted;
    deleted = null;
    return out;
  },
  clear(): void {
    newIds = new Set();
    deleted = null;
  },
};

/**
 * Wraps the API client so every call that creates diary entries reports them – no screen
 * (review, search, barcode, household) has to remember to do it.
 */
export function withDiaryEvents(api: ApiClient): ApiClient {
  return {
    ...api,
    async saveEntries(input) {
      const res = await api.saveEntries(input);
      diaryEvents.saved(res.entries);
      return res;
    },
    async copyMeal(input) {
      const entries = await api.copyMeal(input);
      diaryEvents.saved(entries);
      return entries;
    },
    async acceptShare(id, input) {
      const entries = await api.acceptShare(id, input);
      diaryEvents.saved(entries);
      return entries;
    },
  };
}

/**
 * "Fortryd" after a delete: the same food, amount, meal and day again. The server computes
 * the nutrition from the food (as for every save), so the row comes back with today's values
 * for that food. The original logSource is kept.
 */
export function undoDeleteInput(e: DiaryEntry): NewEntriesInput {
  return {
    date: e.date,
    meal: e.meal,
    items: [
      {
        foodId: e.foodId,
        grams: e.grams,
        unit: e.unit,
        unitCount: e.unitCount,
        logSource: e.logSource,
      },
    ],
  };
}
