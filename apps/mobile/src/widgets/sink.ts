import type { WidgetSink } from '@/lib/widget-sync';

type TodayWidgetModule = {
  default: {
    updateTimeline(entries: Parameters<WidgetSink['setTimeline']>[0]): void;
    updateSnapshot(props: Parameters<WidgetSink['setSnapshot']>[0]): void;
  } | null;
};

let widget: TodayWidgetModule['default'] | null | undefined;

/**
 * Loads the widget (expo-widgets `createWidget`) the first time it is needed, never at app start:
 * the module returns null if the native widget cannot be created, and the widget then just stays
 * as it is. (The catch below does not see errors thrown while the module loads – Metro reports
 * those as fatal – so today-widget.tsx catches them itself.)
 */
function todayWidget(): TodayWidgetModule['default'] | null {
  if (widget !== undefined) return widget;
  try {
    widget = (require('./today-widget') as TodayWidgetModule).default;
  } catch {
    widget = null;
  }
  return widget;
}

/**
 * The real widget sink: expo-widgets writes the props to the App Group (`group.app.mundfuld`)
 * and reloads the widget. On web (screenshots) expo-widgets is a no-op stub.
 */
export const todayWidgetSink: WidgetSink = {
  setTimeline(entries) {
    try {
      todayWidget()?.updateTimeline(entries);
    } catch {
      // ignore – the widget keeps its last data
    }
  },
  setSnapshot(props) {
    try {
      todayWidget()?.updateSnapshot(props);
    } catch {
      // ignore
    }
  },
};
