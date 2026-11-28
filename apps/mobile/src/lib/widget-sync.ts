import type { DiaryDay } from '@mundfuld/shared';
import type { ApiClient } from './api';
import { localDateString } from './format';
import {
  signedOutWidgetProps,
  type WidgetProps,
  widgetTimeline,
  type WidgetTimelineEntry,
} from './widget-data';

/** Where widget data goes: the expo-widgets widget in the App Group (src/widgets/sink.ts). */
export type WidgetSink = {
  /** Today's numbers now + a zeroed entry at the next midnight. */
  setTimeline(entries: WidgetTimelineEntry[]): void;
  /** Replace everything with one snapshot (signed out). */
  setSnapshot(props: WidgetProps): void;
};

/** After a save/edit/delete/copy, wait this long for the screen's own diary reload. */
export const WIDGET_REFRESH_DELAY_MS = 1500;

type Options = {
  now?: () => Date;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
};

export type WidgetSync = {
  /** Wraps the API client: today's diary loads update the widget, writes refresh it. */
  wrap(api: ApiClient): ApiClient;
  /** Logout, account deletion, demo end (401): the widget forgets the numbers. */
  clear(): void;
};

/**
 * Keeps the widget in step with the diary without touching every screen:
 * - every `getDiary(today)` (diary screen, entry sheet) writes today's totals and targets;
 * - every write that can change today (save entries from review/search/barcode, edit, move,
 *   delete, copy meal, log a saved meal, goals) schedules a `getDiary(today)` – cancelled when
 *   the screen reloads today's diary itself within WIDGET_REFRESH_DELAY_MS, so a normal
 *   save → back to the diary costs no extra request.
 * Widget failures never reach the user (the widget is an extra).
 */
export function createWidgetSync(sink: WidgetSink, options: Options = {}): WidgetSync {
  const now = options.now ?? (() => new Date());
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer =
    options.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  let pending: unknown = null;
  // Bumped on clear(), so an answer that arrives after logout is not written.
  let generation = 0;

  function safe(fn: () => void) {
    try {
      fn();
    } catch {
      // The widget is an extra; never break the app over it.
    }
  }

  function cancel() {
    if (pending !== null) clearTimer(pending);
    pending = null;
  }

  function write(day: DiaryDay, gen: number) {
    if (gen !== generation) return;
    const entries = widgetTimeline(day, now());
    if (entries) safe(() => sink.setTimeline(entries));
  }

  function wrap(api: ApiClient): ApiClient {
    async function getDiary(date: string): Promise<DiaryDay> {
      const gen = generation;
      const isToday = date === localDateString(now());
      if (isToday) cancel();
      const day = await api.getDiary(date);
      if (isToday) write(day, gen);
      return day;
    }

    function refreshSoon() {
      cancel();
      const gen = generation;
      pending = setTimer(() => {
        pending = null;
        if (gen !== generation) return;
        api.getDiary(localDateString(now())).then(
          (day) => write(day, gen),
          () => undefined,
        );
      }, WIDGET_REFRESH_DELAY_MS);
    }

    function after<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
      return async (...args: A): Promise<R> => {
        const out = await fn(...args);
        refreshSoon();
        return out;
      };
    }

    return {
      ...api,
      getDiary,
      saveEntries: after(api.saveEntries),
      patchEntry: after(api.patchEntry),
      deleteEntry: after(api.deleteEntry),
      copyMeal: after(api.copyMeal),
      logSavedMeal: after(api.logSavedMeal),
      saveGoals: after(api.saveGoals),
    };
  }

  return {
    wrap,
    clear() {
      generation += 1;
      cancel();
      safe(() => sink.setSnapshot(signedOutWidgetProps()));
    },
  };
}
