import type { WidgetSink } from '@/lib/widget-sync';
import TodayWidget from './today-widget';

/**
 * The real widget sink: expo-widgets writes the props to the App Group (`group.app.mundfuld`)
 * and reloads the widget. On web (screenshots) expo-widgets is a no-op stub.
 */
export const todayWidgetSink: WidgetSink = {
  setTimeline(entries) {
    TodayWidget.updateTimeline(entries);
  },
  setSnapshot(props) {
    TodayWidget.updateSnapshot(props);
  },
};
