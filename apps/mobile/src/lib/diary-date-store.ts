import { type Meal, mealForTime } from '@mundfuld/shared';
import { localDateString } from './format';

/**
 * The day the diary shows, shared with the tab bar's "Log mad" accessory (which lives outside
 * the diary screen), so logging while "I går" is shown saves to yesterday. Only in memory:
 * a cold start always opens today.
 */
type Selection = {
  date: string;
  /** The diary showed today when it was set: "Log mad" follows the clock (past midnight too). */
  isToday: boolean;
};

let selection: Selection | null = null;

export const diaryDateStore = {
  /** Called by the diary whenever its date changes. */
  set(date: string, today = localDateString()): void {
    selection = { date, isToday: date === today };
  },
  get(): Selection | null {
    return selection;
  },
  /** Logout: the next user starts on today. */
  clear(): void {
    selection = null;
  },
};

/** The diary's default meal for a day: from the clock today, otherwise aftensmad. */
export function defaultMealFor(date: string, now = new Date()): Meal {
  return date === localDateString(now) ? mealForTime(now) : 'dinner';
}

/**
 * Params for /log from the shown day: `{ dato, maaltid }`. Today (or nothing set) follows the
 * clock; another day keeps that date with the diary's default meal for it.
 */
export function logParamsForDiary(now = new Date()): { dato: string; maaltid: Meal } {
  const today = localDateString(now);
  const date = selection && !selection.isToday ? selection.date : today;
  return { dato: date, maaltid: defaultMealFor(date, now) };
}
