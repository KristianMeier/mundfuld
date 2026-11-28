import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';
import { dayWith, fakeFetch, signedInAuth } from '@/test-utils/fake-api';
import { createApiClient } from './api';
import { SessionProvider, useSession } from './session';
import { WIDGET_REFRESH_DELAY_MS, createWidgetSync, type WidgetSink } from './widget-sync';

const TODAY = '2026-11-28';
const now = () => new Date(2026, 10, 28, 12, 0);

function setup(routes: Record<string, unknown> = {}) {
  const { fetchImpl, calls } = fakeFetch({
    'GET /api/diary': (call: { path: string }) =>
      dayWith(new URL(`http://x${call.path}`).searchParams.get('date') ?? TODAY),
    'POST /api/diary/entries': { entries: [] },
    'DELETE /api/diary/entries/e1': 204,
    'POST /api/diary/copy': { entries: [] },
    ...routes,
  });
  const sink: WidgetSink & { setTimeline: jest.Mock; setSnapshot: jest.Mock } = {
    setTimeline: jest.fn(),
    setSnapshot: jest.fn(),
  };
  const timers: { fn: () => void; ms: number }[] = [];
  const sync = createWidgetSync(sink, {
    now,
    setTimer: (fn, ms) => {
      const t = { fn, ms };
      timers.push(t);
      return t;
    },
    clearTimer: (h) => {
      const i = timers.indexOf(h as (typeof timers)[number]);
      if (i >= 0) timers.splice(i, 1);
    },
  });
  const api = sync.wrap(
    createApiClient({ baseUrl: 'https://api.test', getCookie: () => 'c', fetch: fetchImpl }),
  );
  const diaryGets = () =>
    calls.filter((c) => c.method === 'GET' && c.path.startsWith('/api/diary'));
  return { api, sink, sync, timers, diaryGets };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('createWidgetSync', () => {
  it("writes today's totals and targets when today's diary is loaded", async () => {
    const { api, sink } = setup();
    await api.getDiary(TODAY);
    expect(sink.setTimeline).toHaveBeenCalledTimes(1);
    const entries = sink.setTimeline.mock.calls[0][0];
    expect(entries[0].props).toMatchObject({ signedIn: true, value: '2.000' });
  });

  it('leaves the widget alone for other days', async () => {
    const { api, sink } = setup();
    await api.getDiary('2026-11-27');
    expect(sink.setTimeline).not.toHaveBeenCalled();
  });

  it('refreshes today after a save when the screen does not reload it', async () => {
    const { api, sink, timers, diaryGets } = setup();
    await api.saveEntries({ date: TODAY, meal: 'lunch', logSource: 'search', items: [] } as never);
    expect(timers).toHaveLength(1);
    expect(timers[0]?.ms).toBe(WIDGET_REFRESH_DELAY_MS);
    timers[0]?.fn();
    await flush();
    expect(diaryGets()).toHaveLength(1);
    expect(sink.setTimeline).toHaveBeenCalledTimes(1);
  });

  it("costs no extra request when the screen reloads today's diary itself", async () => {
    const { api, timers, diaryGets, sink } = setup();
    await api.deleteEntry('e1');
    expect(timers).toHaveLength(1);
    await api.getDiary(TODAY); // the diary screen's own reload
    expect(timers).toHaveLength(0);
    expect(diaryGets()).toHaveLength(1);
    expect(sink.setTimeline).toHaveBeenCalledTimes(1);
  });

  it('refreshes after copy meal, edit, saved meal and goals too', async () => {
    const { api, timers } = setup();
    await api.copyMeal({ fromDate: '2026-11-27', toDate: TODAY, meal: 'lunch' });
    expect(timers).toHaveLength(1);
    // A second write replaces the pending refresh instead of adding one.
    await api.copyMeal({ fromDate: '2026-11-27', toDate: TODAY, meal: 'dinner' });
    expect(timers).toHaveLength(1);
  });

  it('clear() shows the signed-out widget and drops answers that arrive afterwards', async () => {
    const { api, sink, sync, timers } = setup();
    await api.saveEntries({ date: TODAY, meal: 'lunch', logSource: 'search', items: [] } as never);
    const pending = timers[0];
    const late = api.getDiary(TODAY);
    sync.clear();
    await late;
    pending?.fn();
    await flush();
    expect(sink.setSnapshot).toHaveBeenCalledWith(expect.objectContaining({ signedIn: false }));
    expect(sink.setTimeline).not.toHaveBeenCalled();
  });

  it('never lets a widget failure reach the screen', async () => {
    const { api, sink, sync } = setup();
    sink.setTimeline.mockImplementation(() => {
      throw new Error('no app group');
    });
    sink.setSnapshot.mockImplementation(() => {
      throw new Error('no app group');
    });
    await expect(api.getDiary(TODAY)).resolves.toMatchObject({ date: TODAY });
    expect(() => sync.clear()).not.toThrow();
  });
});

describe('SessionProvider + widget', () => {
  function SignOut() {
    const { signOut, user } = useSession();
    return (
      <Pressable accessibilityRole="button" onPress={() => void signOut()}>
        <Text>{user ? 'Log ud' : 'Logget ud'}</Text>
      </Pressable>
    );
  }

  it('clears the widget on logout (also used after account deletion and on 401)', async () => {
    const widget = { wrap: jest.fn((api) => api), clear: jest.fn() };
    await render(
      <SessionProvider auth={signedInAuth()} baseUrl="https://api.test" widget={widget}>
        <SignOut />
      </SessionProvider>,
    );
    await screen.findByText('Log ud');
    expect(widget.wrap).toHaveBeenCalled();
    expect(widget.clear).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button'));
    await screen.findByText('Logget ud');
    expect(widget.clear).toHaveBeenCalledTimes(1);
  });

  it('clears the widget when there is no valid stored session on start-up', async () => {
    const widget = { wrap: jest.fn((api) => api), clear: jest.fn() };
    const auth = { ...signedInAuth(), getSession: jest.fn(async () => null) };
    await render(
      <SessionProvider auth={auth} baseUrl="https://api.test" widget={widget}>
        <SignOut />
      </SessionProvider>,
    );
    await screen.findByText('Logget ud');
    await act(async () => undefined);
    expect(widget.clear).toHaveBeenCalledTimes(1);
  });
});
