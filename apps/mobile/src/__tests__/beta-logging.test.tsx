import type { BetaFeature, FoodCandidate, ParseResult } from '@mundfuld/shared';
import { Slot } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { ActionSheetIOS, Alert as RNAlert } from 'react-native';
import LogScreen from '@/app/log';
import LoginScreen from '@/app/login';
import ExtraFeaturesScreen from '@/app/(tabs)/settings/features';
import { OfflineQueueSection } from '@/components/offline-queue-list';
import { da } from '@/i18n/da';
import type { AuthService } from '@/lib/auth';
import {
  type NetworkProbe,
  type QueueStore,
  type QueuedLog,
  createOfflineQueue,
  setOfflineQueue,
} from '@/lib/offline-queue';
import { placeStore } from '@/lib/place-store';
import { SessionProvider } from '@/lib/session';

// RN's FormData keeps file parts as { uri, name, type } (as on the phone).
const RNFormData = require('react-native/Libraries/Network/FormData').default as typeof FormData;
const NodeFormData = globalThis.FormData;
beforeAll(() => {
  globalThis.FormData = RNFormData;
});
afterAll(() => {
  globalThis.FormData = NodeFormData;
});

const mockPicker = { launchCameraAsync: jest.fn() };
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  launchCameraAsync: (...a: unknown[]) => mockPicker.launchCameraAsync(...a),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: null })),
}));
jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: {
    manipulate: () => ({
      resize() {
        return this;
      },
      renderAsync: async () => ({
        width: 1000,
        height: 800,
        saveAsync: async () => ({ uri: 'file:///cache/small.jpg', width: 1000, height: 800 }),
      }),
    }),
  },
  SaveFormat: { JPEG: 'jpeg' },
}));

// --- data ------------------------------------------------------------------------------------

const AI_ID = '0b9a8c7d-1e2f-4a3b-8c9d-0e1f2a3b4c5d';
const PLACE_ID = '2c9a8c7d-1e2f-4a3b-8c9d-0e1f2a3b4c5d';
const rugbroed: FoodCandidate = {
  foodId: '6f1c1f3e-8c7a-4a43-9d8e-0e1f2a3b4c5d',
  name: 'Rugbrød, fuldkorn',
  source: 'fcdb',
  score: 0.9,
  per100g: { kcal: 210, protein: 6, carbs: 38, fat: 2 },
  computed: { kcal: 189, protein: 5.4, carbs: 34.2, fat: 1.8 },
  category: 'Brød',
};
const leverpostej: FoodCandidate = {
  ...rugbroed,
  foodId: '7a2d2e4f-9d8b-4b54-8e9f-1f2a3b4c5d6e',
  name: 'Leverpostej',
  category: 'Pålægsvarer',
};
const parse: ParseResult = {
  aiRequestId: AI_ID,
  items: [
    {
      aiName: 'rugbrød',
      quantity: { grams: 90, unit: 'skive', unitCount: 2 },
      aiConfidence: 'high',
      match: rugbroed,
      alternatives: [],
      needsReview: false,
    },
    {
      aiName: 'leverpostej',
      quantity: { grams: 35, unit: 'skive', unitCount: 2 },
      aiConfidence: 'high',
      match: leverpostej,
      alternatives: [],
      needsReview: false,
      dateOffset: -1,
      meal: 'dinner',
    },
  ],
  skipped: [],
};

type Call = { url: string; method: string; body: unknown };

function formFields(form: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const parts = (
    form as unknown as {
      getParts: () => { fieldName: string; string?: string; uri?: string }[];
    }
  ).getParts();
  for (const p of parts) out[p.fieldName] = p.uri ? { uri: p.uri } : p.string;
  return out;
}

function server(beta: BetaFeature[], override: (c: Call) => unknown = () => undefined) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    const body =
      init.body instanceof FormData
        ? formFields(init.body)
        : init.body
          ? JSON.parse(String(init.body))
          : undefined;
    const call = { url: url.replace('https://api.test', ''), method: init.method ?? 'GET', body };
    calls.push(call);
    const custom = override(call);
    const res =
      custom !== undefined
        ? custom
        : call.url === '/api/profile'
          ? {
              profile: {
                kcalTarget: null,
                proteinGTarget: null,
                autoSendTranscript: false,
                betaFeatures: beta,
              },
            }
          : call.url === '/api/log/parse'
            ? parse
            : call.url.endsWith('/source')
              ? {
                  foodId: rugbroed.foodId,
                  name: rugbroed.name,
                  source: 'fcdb',
                  per100g: {
                    kcal: 210,
                    protein: 6,
                    carbs: 38,
                    fat: 2,
                    fiber: 7,
                    sugar: null,
                    salt: 0.15,
                  },
                  fcdb: {
                    foodId: '1234',
                    foodGroup: 'Brød',
                    version: '6.1',
                    doiUrl: 'https://doi.org/x',
                  },
                  off: null,
                }
              : call.url === '/api/places' && call.method === 'GET'
                ? { places: [{ id: PLACE_ID, name: 'Kantinen', lastUsedAt: null }] }
                : { entries: [] };
    if (res instanceof Response) return res;
    return new Response(JSON.stringify(res), {
      status: call.method === 'POST' ? 201 : 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls, of: (u: string) => calls.filter((c) => c.url === u) };
}

const user = { id: 'u1', name: 'Sofie', email: 'sofie@example.com', needsConsent: false };
function auth(signedIn = true): AuthService & { startDemo: jest.Mock } {
  return {
    getSession: jest.fn(async () => (signedIn ? user : null)),
    signIn: jest.fn(async () => user),
    signUp: jest.fn(async () => user),
    startDemo: jest.fn(async () => user),
    signOut: jest.fn(async () => undefined),
    getCookie: jest.fn(async () => 'better-auth.session_token=abc'),
    signInSocial: jest.fn(async () => user),
    acceptConsent: jest.fn(async () => user),
  };
}

function layout(fetchImpl: typeof fetch, a: AuthService = auth()) {
  return function Layout() {
    return (
      <SessionProvider auth={a} baseUrl="https://api.test" fetch={fetchImpl}>
        <Slot />
      </SessionProvider>
    );
  };
}

async function openLog(fetchImpl: typeof fetch, url = '/log?mode=text') {
  await renderRouter(
    { _layout: layout(fetchImpl), index: () => null, log: LogScreen, pick: () => null },
    { initialUrl: url },
  );
}

async function writeAndFind(text = 'to rugbrød med leverpostej') {
  await fireEvent.changeText(screen.getByLabelText(da.log.textLabel), text);
  await fireEvent.press(screen.getByRole('button', { name: da.log.submit }));
}

function memoryQueue(online: { value: boolean }) {
  let saved: QueuedLog[] = [];
  const store: QueueStore = {
    load: async () => saved,
    save: async (items) => {
      saved = items;
    },
    keepPhoto: async (_u, id) => `file:///documents/offline-queue/${id}.jpg`,
    deleteFile: () => undefined,
    clear: async () => {
      saved = [];
    },
  };
  let cb: (() => void) | null = null;
  const net: NetworkProbe = {
    isOnline: async () => online.value,
    onOnline: (c) => {
      cb = c;
      return () => (cb = null);
    },
  };
  return { queue: createOfflineQueue(store, net), goOnline: () => cb?.() };
}

beforeEach(() => {
  jest.clearAllMocks();
  placeStore.clear();
  setOfflineQueue(null);
  mockPicker.launchCameraAsync.mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///cache/camera.jpg', width: 4000, height: 3000 }],
  });
});

// --- tests -----------------------------------------------------------------------------------

describe('without beta switches', () => {
  it('shows no beta UI on the review and saves one date and meal', async () => {
    const s = server([]);
    await openLog(s.fetchImpl);
    await writeAndFind();
    expect(await screen.findByText('Rugbrød, fuldkorn')).toBeTruthy();
    expect(screen.getByText('pålæg til 2 skiver ≈ 35 g')).toBeTruthy();
    expect(screen.queryByTestId('source-info')).toBeNull();
    expect(screen.queryByTestId('refine-panel')).toBeNull();
    expect(screen.queryByTestId('review-group')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: da.review.save }));
    await waitFor(() => expect(s.of('/api/diary/entries')).toHaveLength(1));
    const items = (s.of('/api/diary/entries')[0]?.body as { items: object[] }).items;
    expect(items[1]).not.toHaveProperty('date');
  });
});

describe('beta "sources"', () => {
  it('opens the source card with "Ikke oplyst i kilden" and two decimals below 1 g', async () => {
    const s = server(['sources']);
    await openLog(s.fetchImpl);
    await writeAndFind();
    const buttons = await screen.findAllByRole('button', { name: da.sources.open(rugbroed.name) });
    await fireEvent.press(buttons[0]!);
    expect(await screen.findByTestId('source-card')).toBeTruthy();
    expect(s.of(`/api/foods/${rugbroed.foodId}/source`)).toHaveLength(1);
    expect(screen.getByText(da.sources.fcdbName('6.1'))).toBeTruthy();
    expect(screen.getByText(da.sources.missing)).toBeTruthy();
    expect(screen.getByText('0,15 g')).toBeTruthy();
    expect(screen.getByTestId('source-ai')).toBeTruthy();
  });
});

describe('beta "multiMeal"', () => {
  it('groups by day and meal, moves a group and saves per-item date and meal', async () => {
    const sheet = jest
      .spyOn(ActionSheetIOS, 'showActionSheetWithOptions')
      .mockImplementation((options, cb) => {
        // Choose "Mellemmåltider" in the meal menu.
        const i = options.options.indexOf(da.diary.meals.snack);
        cb(i);
      });
    const s = server(['multiMeal']);
    await openLog(s.fetchImpl);
    await writeAndFind();
    const groups = await screen.findAllByTestId('review-group');
    expect(groups).toHaveLength(2);
    expect(screen.getByText(`${da.multiMeal.yesterday} · ${da.diary.meals.dinner}`)).toBeTruthy();

    const yesterday = `${da.multiMeal.yesterday} · ${da.diary.meals.dinner}`;
    await fireEvent.press(
      screen.getByRole('button', {
        name: `${da.multiMeal.moveLabel(yesterday)}: ${da.review.meal}`,
      }),
    );
    expect(sheet).toHaveBeenCalled();
    expect(
      await screen.findByText(`${da.multiMeal.yesterday} · ${da.diary.meals.snack}`),
    ).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: da.review.save }));
    await waitFor(() => expect(s.of('/api/diary/entries')).toHaveLength(1));
    const items = (
      s.of('/api/diary/entries')[0]?.body as { items: { date: string; meal: string }[] }
    ).items;
    expect(items[0]?.meal).toBeDefined();
    expect(items.find((i) => i.meal === 'snack')).toBeTruthy();
    expect(new Set(items.map((i) => i.date)).size).toBe(2);
  });
});

describe('beta "refine"', () => {
  it('corrects the list with text, highlights the change and can undo it', async () => {
    const s = server(['refine'], (c) =>
      c.url === '/api/log/refine'
        ? {
            aiRequestId: '9b9a8c7d-1e2f-4a3b-8c9d-0e1f2a3b4c5d',
            changes: [
              {
                op: 'update_quantity',
                index: 0,
                quantity: { grams: 45, unit: 'skive', unitCount: 1 },
              },
            ],
            skipped: [],
          }
        : undefined,
    );
    await openLog(s.fetchImpl);
    await writeAndFind();
    await screen.findByTestId('refine-panel');
    await fireEvent.changeText(screen.getByLabelText(da.refine.label), 'kun én skive rugbrød');
    await fireEvent.press(screen.getByTestId('refine-submit'));

    expect(await screen.findByText('1 skive ≈ 45 g')).toBeTruthy();
    expect(screen.getByTestId('changed-updated')).toBeTruthy();
    expect(screen.getByText(da.refine.changed(1))).toBeTruthy();
    expect(s.of('/api/log/refine')[0]?.body).toMatchObject({
      correction: 'kun én skive rugbrød',
      items: [{ name: 'Rugbrød, fuldkorn', grams: 90, foodId: rugbroed.foodId }, { grams: 35 }],
    });

    await fireEvent.press(screen.getByRole('button', { name: da.refine.undo }));
    expect(await screen.findByText('2 skiver ≈ 90 g')).toBeTruthy();
    expect(screen.getByText(da.refine.undone)).toBeTruthy();
  });
});

describe('beta "canteen"', () => {
  it('sends canteen=true with the photo and saves with the chosen place', async () => {
    const s = server(['canteen']);
    await openLog(s.fetchImpl);
    await waitFor(() => expect(s.of('/api/profile').length).toBeGreaterThan(0));
    await act(async () => undefined);
    // With the canteen beta the photo waits for "Find maden" (the switch can still be set).
    await fireEvent.press(await screen.findByRole('tab', { name: da.aiLog.tabs.photo }));
    expect(await screen.findByLabelText(da.aiLog.photo.preview)).toBeTruthy();
    expect(mockPicker.launchCameraAsync).toHaveBeenCalledTimes(1);

    await fireEvent(screen.getByTestId('canteen-toggle'), 'valueChange', true);
    // The most recently used place is chosen.
    expect(await screen.findByText('Kantinen')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: da.aiLog.photo.find }));
    expect(await screen.findByText('Rugbrød, fuldkorn')).toBeTruthy();
    expect(s.of('/api/log/parse')[0]?.body).toMatchObject({ canteen: 'true' });

    await fireEvent.press(screen.getByRole('button', { name: da.review.save }));
    await waitFor(() => expect(s.of('/api/diary/entries')).toHaveLength(1));
    expect(s.of('/api/diary/entries')[0]?.body).toMatchObject({ placeId: PLACE_ID });
  });
});

describe('beta "offline"', () => {
  it('queues text without net, sends it when online and opens "Tjek og gem" from the diary', async () => {
    const online = { value: false };
    const { queue, goOnline } = memoryQueue(online);
    setOfflineQueue(queue);
    const s = server(['offline']);
    const failing = (async (url: string, init?: RequestInit) => {
      if (url.endsWith('/api/log/parse') && !online.value)
        throw new TypeError('Network request failed');
      return s.fetchImpl(url, init);
    }) as unknown as typeof fetch;

    await renderRouter(
      { _layout: layout(failing), index: OfflineQueueSection, log: LogScreen, pick: () => null },
      { initialUrl: '/log?mode=text' },
    );
    await writeAndFind('to rugbrød');
    expect(await screen.findByText(da.offline.queued)).toBeTruthy();
    expect(queue.snapshot().items).toMatchObject([
      { kind: 'text', text: 'to rugbrød', status: 'waiting' },
    ]);

    // Opening the diary sends nothing while still offline …
    await renderRouter(
      { _layout: layout(failing), index: OfflineQueueSection, log: LogScreen, pick: () => null },
      { initialUrl: '/' },
    );
    expect(await screen.findByText(da.offline.waiting)).toBeTruthy();
    // … and the queue is sent when the phone comes online.
    await act(async () => {
      online.value = true;
      goOnline();
    });
    await waitFor(() => expect(queue.snapshot().items[0]?.status).toBe('ready'));
    expect(await screen.findByText(da.offline.ready)).toBeTruthy();
    expect(s.of('/api/log/parse')[0]?.body).toMatchObject({ text: 'to rugbrød' });
  });

  it('shows the queue in the diary and opens the review from it', async () => {
    const { queue } = memoryQueue({ value: true });
    setOfflineQueue(queue);
    const s = server(['offline']);
    const item = await queue.enqueue({
      userId: 'u1',
      kind: 'text',
      text: 'to rugbrød',
      date: '2026-11-27',
      localTime: '2026-11-27T12:00',
    });
    await renderRouter(
      {
        _layout: layout(s.fetchImpl),
        index: OfflineQueueSection,
        log: LogScreen,
        pick: () => null,
      },
      { initialUrl: '/' },
    );
    const row = await screen.findByRole('button', {
      name: da.offline.reviewLabel(da.offline.textItem('to rugbrød')),
    });
    await fireEvent.press(row);
    expect(await screen.findByText('Rugbrød, fuldkorn')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: da.review.save }));
    await waitFor(() => expect(s.of('/api/diary/entries')).toHaveLength(1));
    expect(s.of('/api/diary/entries')[0]?.body).toMatchObject({
      date: '2026-11-27',
      aiRequestId: AI_ID,
    });
    await waitFor(() =>
      expect(queue.snapshot().items.find((i) => i.id === item.id)).toBeUndefined(),
    );
  });
});

describe('login', () => {
  it('"Prøv uden at oprette konto" starts the demo after the consent alert', async () => {
    const alert = jest.spyOn(RNAlert, 'alert').mockImplementation((_t, _x, buttons) => {
      buttons?.find((b) => b.text === da.auth.demoStart)?.onPress?.();
    });
    const a = auth(false);
    await renderRouter(
      { _layout: layout(server([]).fetchImpl, a), login: LoginScreen, index: () => null },
      { initialUrl: '/login' },
    );
    await fireEvent.press(screen.getByRole('button', { name: da.auth.demoButton }));
    expect(alert).toHaveBeenCalledWith(
      da.auth.demoAlertTitle,
      da.auth.demoConsent,
      expect.any(Array),
    );
    await waitFor(() =>
      expect(a.startDemo).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)),
    );
    alert.mockRestore();
  });
});

describe('settings → Ekstra funktioner', () => {
  it('has the logging switches under Ekstra funktioner with their state', async () => {
    const s = server(['sources']);
    await renderRouter(
      { _layout: layout(s.fetchImpl), index: ExtraFeaturesScreen },
      { initialUrl: '/' },
    );
    const sw = await screen.findByLabelText(da.beta.features.sources.title);
    await waitFor(() => expect(sw.props.accessibilityState).toMatchObject({ checked: true }));
    for (const f of ['refine', 'multiMeal', 'offline', 'canteen'] as const) {
      expect(
        screen.getByLabelText(da.beta.features[f].title).props.accessibilityState,
      ).toMatchObject({
        checked: false,
      });
    }
  });
});
