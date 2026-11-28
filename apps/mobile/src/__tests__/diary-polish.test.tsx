import { Slot } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { ActionSheetIOS, Alert } from 'react-native';
import DiaryScreen from '@/app/(tabs)/(diary)/index';
import EntrySheet from '@/app/entry';
import { resetRingAnimation } from '@/components/plate';
import { da } from '@/i18n/da';
import type { AuthService, SessionUser } from '@/lib/auth';
import { createDiaryCache, memoryStorage, setDiaryCache } from '@/lib/diary-cache';
import { diaryDateStore, logParamsForDiary } from '@/lib/diary-date-store';
import { diaryEvents } from '@/lib/diary-events';
import { addDays } from '@/lib/dates';
import { localDateString } from '@/lib/format';
import { SessionProvider } from '@/lib/session';
import {
  ENTRY_ID,
  type Routes,
  dayWith,
  entry,
  fakeFetch,
  layoutWith,
  rugbroedDetail,
  signedInAuth,
} from '@/test-utils/fake-api';

// The SwiftUI views (@expo/ui) do not render in Jest: the meal menu becomes the action-sheet
// button, the calendar and plate sheets plain views while open.
jest.mock('@/components/meal-menu', () => {
  const actual = jest.requireActual('@/components/meal-menu');
  return { ...actual, MealMenu: actual.MealMenuFallback };
});
jest.mock('@/components/calendar-sheet', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');
  return {
    CalendarSheet: ({ open, date, onPick }: { open: boolean; date: string; onPick: (d: string) => void }) =>
      open
        ? React.createElement(
            Pressable,
            {
              testID: 'calendar-sheet',
              accessibilityRole: 'button',
              onPress: () => {
                const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
                const prev = new Date(y, m - 1, d - 2, 12);
                const pad = (n: number) => String(n).padStart(2, '0');
                onPick(`${prev.getFullYear()}-${pad(prev.getMonth() + 1)}-${pad(prev.getDate())}`);
              },
            },
            React.createElement(Text, null, 'pick'),
          )
        : null,
  };
});
jest.mock('@/components/plate-detail-sheet', () => {
  const React = require('react');
  const { Text, View } = require('react-native');
  const { plateDetailRows } = jest.requireActual('@/lib/plate-summary');
  return {
    PlateDetailSheet: ({ open, day, burned }: { open: boolean; day: unknown; burned: number }) => {
      if (!open || !day) return null;
      const rows = plateDetailRows(day, burned);
      return React.createElement(
        View,
        { testID: 'plate-detail' },
        [...rows.energy, ...rows.macros].map((r: { label: string; value: string }) =>
          React.createElement(Text, { key: r.label }, `${r.label}: ${r.value}`),
        ),
      );
    },
  };
});

const x = da.diaryExtra;
const today = localDateString();

function routes(extra: Routes = {}): Routes {
  return {
    'GET /api/diary': (c: { path: string }) => {
      const date = new URLSearchParams(c.path.split('?')[1]).get('date') ?? today;
      return dayWith(date, date === today ? [entry] : []);
    },
    'GET /api/profile': {
      profile: { kcalTarget: 2000, proteinGTarget: 90, autoSendTranscript: false, betaFeatures: [] },
    },
    [`GET /api/foods/${rugbroedDetail.id}`]: rugbroedDetail,
    ...extra,
  };
}

const screens = {
  index: DiaryScreen,
  entry: EntrySheet,
  add: () => null,
  goals: () => null,
  log: () => null,
  signup: () => null,
};

/** gate: hold a request (by path) until the returned promise resolves. */
async function renderDiary(
  r: Routes,
  layout?: () => React.JSX.Element,
  gate?: (path: string) => Promise<void> | null,
) {
  const { fetchImpl: base, calls } = fakeFetch(r);
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    const wait = gate?.(url.replace(/^https?:\/\/[^/]+/, ''));
    if (wait) await wait;
    return base(url, init);
  }) as typeof fetch;
  await renderRouter({ _layout: layout ?? layoutWith(fetchImpl), ...screens }, { initialUrl: '/' });
  return calls;
}

const rowLabel = x.entryLabel(entry.foodName, '2 skiver · 90 g', '189');

beforeEach(() => {
  setDiaryCache(createDiaryCache(memoryStorage()));
  diaryEvents.clear();
  diaryDateStore.clear();
  resetRingAnimation();
});

describe('diary without spinners', () => {
  it('prefetches the day before and after, so a swipe shows it at once', async () => {
    const calls = await renderDiary(routes());
    await screen.findByText(entry.foodName);
    await waitFor(() => {
      expect(calls.some((c) => c.path === `/api/diary?date=${addDays(today, -1)}`)).toBe(true);
      expect(calls.some((c) => c.path === `/api/diary?date=${addDays(today, 1)}`)).toBe(true);
    });
    await fireEvent.press(screen.getByRole('button', { name: da.diaryNav.prevDay }));
    // Yesterday is cached: no dimmed old day, no loading text.
    expect(screen.queryByTestId('stale-day')).toBeNull();
    expect(screen.queryByText(da.common.loading)).toBeNull();
    expect(screen.queryByText(entry.foodName)).toBeNull();
  });

  it('keeps the previous day dimmed while an uncached day loads', async () => {
    let release: () => void = () => undefined;
    const twoBack = addDays(today, -2);
    const held = new Promise<void>((r) => {
      release = r;
    });
    await renderDiary(routes(), undefined, (path) =>
      path === `/api/diary?date=${twoBack}` ? held : null,
    );
    await screen.findByText(entry.foodName);
    await fireEvent.press(screen.getByRole('button', { name: da.diaryNav.calendar }));
    await fireEvent.press(screen.getByTestId('calendar-sheet'));
    expect(await screen.findByTestId('stale-day')).toBeTruthy();
    expect(screen.getByText(entry.foodName)).toBeTruthy();
    expect(screen.queryByText(da.common.loading)).toBeNull();
    await act(async () => release());
    await waitFor(() => expect(screen.queryByTestId('stale-day')).toBeNull());
    expect(screen.queryByText(entry.foodName)).toBeNull();
  });

  it('shows today from the file cache on a cold start before the network answers', async () => {
    const storage = memoryStorage(
      JSON.stringify({ userId: 'u1', date: today, day: dayWith(today, [entry]) }),
    );
    setDiaryCache(createDiaryCache(storage));
    // The network never answers (offline): the cached day is still there.
    await renderDiary(routes(), undefined, (path) =>
      path.startsWith('/api/diary') ? new Promise(() => undefined) : null,
    );
    expect(await screen.findByText(entry.foodName)).toBeTruthy();
  });
});

describe('delete undo', () => {
  it('swipe/menu delete offers "Fortryd", which saves the same entry again', async () => {
    const calls = await renderDiary(
      routes({
        [`DELETE /api/diary/entries/${ENTRY_ID}`]: 204,
        'POST /api/diary/entries': { entries: [{ ...entry, id: 'new-id' }] },
      }),
    );
    const row = await screen.findByRole('button', { name: rowLabel });
    // The row's accessibility action "Slet" (same as the swipe action).
    await act(async () => {
      row.props.onAccessibilityAction({ nativeEvent: { actionName: 'delete' } });
    });
    expect(await screen.findByText(x.deletedName(entry.foodName))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: x.undoLabel(entry.foodName) }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST' && c.path === '/api/diary/entries')).toBeTruthy(),
    );
    expect(calls.find((c) => c.path === '/api/diary/entries')?.body).toEqual({
      date: today,
      meal: 'breakfast',
      items: [
        { foodId: entry.foodId, grams: 90, unit: 'skive', unitCount: 2, logSource: 'search' },
      ],
    });
    expect(await screen.findByText(x.restored)).toBeTruthy();
    // The restored row was highlighted at once – nothing is left to light up on a later visit.
    expect(diaryEvents.takeSaved().size).toBe(0);
  });

  it('a delete in the entry sheet shows "Fortryd" back in the diary', async () => {
    await renderDiary(routes({ [`DELETE /api/diary/entries/${ENTRY_ID}`]: 204 }));
    await fireEvent.press(await screen.findByRole('button', { name: rowLabel }));
    await screen.findByLabelText(da.search.count);
    await fireEvent.press(screen.getByRole('button', { name: da.diaryNav.edit.delete }));
    await waitFor(() => expect(screen).toHavePathname('/'));
    expect(await screen.findByRole('button', { name: x.undoLabel(entry.foodName) })).toBeTruthy();
  });
});

describe('diary details', () => {
  it('highlights rows saved elsewhere when the diary comes back', async () => {
    diaryEvents.saved([{ id: ENTRY_ID }]);
    await renderDiary(routes());
    expect(await screen.findByTestId('entry-new')).toBeTruthy();
  });

  it('row labels include the kcal; "Søg og tilføj" opens search; no barcode in the bar', async () => {
    await renderDiary(routes());
    expect(await screen.findByRole('button', { name: rowLabel })).toBeTruthy();
    expect(screen.queryByRole('button', { name: da.diaryNav.barcodeLabel })).toBeNull();
    await fireEvent.press(
      screen.getByRole('button', { name: x.searchAddTo(da.diary.meals.lunch) }),
    );
    await waitFor(() => expect(screen).toHavePathname('/add'));
    expect(screen).toHaveSearchParams({ dato: today, maaltid: 'lunch' });
  });

  it('the plate is one VoiceOver element; a tap opens the details', async () => {
    await renderDiary(routes());
    await screen.findByText(entry.foodName);
    const plate = screen.getByTestId('plate');
    expect(plate.props.accessibilityLabel).toContain('189 af 2.000 kcal spist');
    await fireEvent.press(plate);
    expect(await screen.findByTestId('plate-detail')).toBeTruthy();
    expect(screen.getByText('Protein: 5,4 af 90 g')).toBeTruthy();
  });

  it('remembers the shown day for the tab bar\'s "Log mad"', async () => {
    await renderDiary(routes());
    await screen.findByText(entry.foodName);
    await fireEvent.press(screen.getByRole('button', { name: da.diaryNav.prevDay }));
    expect(logParamsForDiary()).toEqual({ dato: addDays(today, -1), maaltid: 'dinner' });
  });
});

describe('demo row', () => {
  const demoUser: SessionUser = {
    id: 'u1',
    name: 'Demo',
    email: 'demo-1@demo.mundfuld.invalid',
    needsConsent: false,
    isDemo: true,
    demoExpiresAt: new Date(Date.now() + 23 * 3_600_000 - 60_000).toISOString(),
  };

  it('shows the time left; "Opret konto" deletes the demo after a confirm and signs out', async () => {
    const auth: AuthService = { ...signedInAuth(), getSession: jest.fn(async () => demoUser) };
    const { fetchImpl, calls } = fakeFetch(routes({ 'DELETE /api/me': 204 }));
    const Layout = () => (
      <SessionProvider auth={auth} baseUrl="https://api.test" fetch={fetchImpl}>
        <Slot />
      </SessionProvider>
    );
    await renderDiary({}, Layout);
    expect(await screen.findByText('Prøveadgang – slettes om 23 t')).toBeTruthy();
    jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons) => {
      buttons?.find((b) => b.text === x.demo.confirmCreate)?.onPress?.();
    });
    await fireEvent.press(screen.getByRole('button', { name: x.demo.createLabel }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.path === '/api/me')).toBe(true));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalled());
  });

  it('stays as it was when the user cancels (no "Sletter…" before a yes)', async () => {
    const auth: AuthService = { ...signedInAuth(), getSession: jest.fn(async () => demoUser) };
    const { fetchImpl, calls } = fakeFetch(routes({ 'DELETE /api/me': 204 }));
    const Layout = () => (
      <SessionProvider auth={auth} baseUrl="https://api.test" fetch={fetchImpl}>
        <Slot />
      </SessionProvider>
    );
    await renderDiary({}, Layout);
    await screen.findByText('Prøveadgang – slettes om 23 t');
    let cancel: (() => void) | undefined;
    jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons) => {
      cancel = buttons?.find((b) => b.style === 'cancel')?.onPress as (() => void) | undefined;
    });
    await fireEvent.press(screen.getByRole('button', { name: x.demo.createLabel }));
    // While the dialog is open the row still says "Opret konto".
    expect(screen.queryByText(x.demo.ending)).toBeNull();
    await act(async () => cancel?.());
    expect(screen.getByText(x.demo.create)).toBeTruthy();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('is not shown for a real account', async () => {
    await renderDiary(routes());
    await screen.findByText(entry.foodName);
    expect(screen.queryByTestId('demo-row')).toBeNull();
  });
});

describe('diary (R2)', () => {
  it('"Samme som i går" highlights the copied rows at once; "Intet at kopiere" is a notice', async () => {
    let copied = [{ ...entry, id: 'copied-1' }];
    await renderDiary(routes({ 'POST /api/diary/copy': () => ({ entries: copied }) }));
    await screen.findByText(entry.foodName);
    const sheet = jest
      .spyOn(ActionSheetIOS, 'showActionSheetWithOptions')
      .mockImplementation((opts, cb) => cb(opts.options.indexOf(da.diaryNav.copyFromYesterday)));
    await fireEvent.press(screen.getByRole('button', { name: da.diaryNav.mealMenu(da.diary.meals.lunch) }));
    expect(await screen.findByText(da.diaryNav.copied)).toBeTruthy();
    expect(diaryEvents.takeSaved().size).toBe(0);

    copied = [];
    await fireEvent.press(screen.getByRole('button', { name: da.diaryNav.mealMenu(da.diary.meals.lunch) }));
    expect(await screen.findByTestId('notice')).toHaveTextContent(da.diaryNav.nothingToCopy);
    expect(screen.queryByRole('alert')).toBeNull();
    sheet.mockRestore();
  });

  it('stacks a row at accessibility text sizes (Jest: fontScale 2)', async () => {
    await renderDiary(routes());
    await screen.findByText(entry.foodName);
    expect(screen.getByTestId('entry-stacked')).toBeTruthy();
  });

  it('"Log mad" in the bar logs to the shown day (logParamsForDiary)', async () => {
    await renderDiary(routes());
    await screen.findByText(entry.foodName);
    await fireEvent.press(screen.getByRole('button', { name: da.diaryNav.prevDay }));
    await fireEvent.press(screen.getAllByRole('button', { name: da.diary.logFood })[0]!);
    await waitFor(() => expect(screen).toHavePathname('/log'));
    expect(screen).toHaveSearchParams({ dato: addDays(today, -1), maaltid: 'dinner' });
  });
});
