import type { DiaryDay } from '@mundfuld/shared';
import { da } from '@/i18n/da';
import { addDays, parseLocalDate } from './dates';
import { formatDa, localDateString } from './format';
import { fraction } from './progress';

/**
 * What the Home Screen / Lock Screen widget shows (DESIGN-APP.md "Native-only features" 1).
 * expo-widgets stores these props in the App Group (`group.app.mundfuld`), where the widget
 * extension reads them. Privacy: only today's totals and targets as display-ready strings –
 * never food names, meals or entries. The widget function cannot import anything, so every
 * text (Danish, from da.ts) and every formatted number is computed here.
 */
export type WidgetProps = {
  /** false = signed out (or never signed in): the widget asks the user to open the app. */
  signedIn: boolean;
  /** The big number: kcal left (or over) with a target, kcal eaten without. "1.234". */
  value: string;
  /** "kcal tilbage" / "kcal over målet" / "kcal spist". */
  valueLabel: string;
  /**
   * Ring fill 0–1 (eaten / target); left out without a kcal target (no ring). Never null: expo-widgets
   * turns null into NSNull, and UserDefaults throws on it (docs/decisions/crash-build-7.md).
   */
  progress?: number;
  /** "45 / 90 g protein" or "45 g protein". */
  protein: string;
  /** "kcal" (the circular Lock Screen widget without a target). */
  unit: string;
  /** The medium widget's button. */
  logLabel: string;
  /** Shown when signed out. */
  signedOutText: string;
  /** Accessibility label for the whole widget. */
  summary: string;
  /** Deep links (the widget function cannot import constants). */
  logUrl: string;
  openUrl: string;
};

/** Deep link of the medium widget's "Log mad" button (expo-router opens /log on the voice tab). */
export const WIDGET_LOG_URL = 'mundfuld://log?mode=voice';
/** Tapping anywhere else opens the diary. */
export const WIDGET_OPEN_URL = 'mundfuld://';

type Totals = { kcal: number; protein: number };
type Targets = DiaryDay['targets'];

/** Widget props for a day with these totals and targets. */
export function widgetProps(totals: Totals, targets: Targets): WidgetProps {
  const t = da.widget;
  const eaten = Math.max(0, totals.kcal);
  const target = targets.kcal;
  const proteinG = formatDa(Math.max(0, totals.protein), 0);
  const protein =
    targets.protein !== null
      ? t.proteinOf(proteinG, formatDa(targets.protein, 0))
      : t.protein(proteinG);
  if (target === null) {
    const value = formatDa(eaten, 0);
    return {
      ...base(),
      value,
      valueLabel: da.diary.eaten,
      protein,
      summary: `${value} ${da.diary.eaten}, ${protein}`,
    };
  }
  const over = eaten > target;
  const value = formatDa(Math.abs(target - eaten), 0);
  const valueLabel = over ? da.diary.overShort : da.diary.left;
  return {
    ...base(),
    value,
    valueLabel,
    progress: fraction(eaten, target),
    protein,
    summary: `${value} ${valueLabel}, ${protein}`,
  };
}

/** The signed-out widget (after logout, account deletion or when a demo ends). */
export function signedOutWidgetProps(): WidgetProps {
  return {
    ...base(),
    signedIn: false,
    value: '',
    valueLabel: '',
    protein: '',
    summary: da.widget.signedOut,
  };
}

function base(): Pick<
  WidgetProps,
  'signedIn' | 'unit' | 'logLabel' | 'signedOutText' | 'logUrl' | 'openUrl'
> {
  return {
    signedIn: true,
    unit: da.units.kcal,
    logLabel: da.tabs.log,
    signedOutText: da.widget.signedOut,
    logUrl: WIDGET_LOG_URL,
    openUrl: WIDGET_OPEN_URL,
  };
}

export type WidgetTimelineEntry = { date: Date; props: WidgetProps };

/**
 * The widget timeline for today's diary: today's numbers now, and at the next local midnight
 * the same targets with nothing eaten – so the widget never shows yesterday's totals as
 * "today" when the app has not been opened since. Returns null for any other date than today
 * (the diary screen also loads other days).
 */
export function widgetTimeline(day: DiaryDay, now = new Date()): WidgetTimelineEntry[] | null {
  const today = localDateString(now);
  if (day.date !== today) return null;
  const midnight = parseLocalDate(addDays(today, 1));
  midnight.setHours(0, 0, 0, 0);
  return [
    { date: now, props: widgetProps(day.totals, day.targets) },
    { date: midnight, props: widgetProps({ kcal: 0, protein: 0 }, day.targets) },
  ];
}
