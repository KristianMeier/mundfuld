import { type BarcodeProduct, type HistoryResponse, addIsoDays, mondayOf } from '@mundfuld/shared';
import { Slot } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert as RNAlert, Text } from 'react-native';
import BarcodeScreen from '@/app/barcode';
import HistoryScreen from '@/app/(tabs)/history';
import SettingsScreen from '@/app/(tabs)/settings';
import SourcesScreen from '@/app/(tabs)/settings/sources';
import { da } from '@/i18n/da';
import type { AuthService } from '@/lib/auth';
import { localDateString } from '@/lib/format';
import { SessionProvider } from '@/lib/session';
import { ThemeProvider, type ThemeStorage, useTheme } from '@/theme/use-theme';

// --- native modules -------------------------------------------------------------------------

type ScanHandler = (r: { data: string; type: string }) => void;
const mockCamera: {
  granted: boolean;
  grantOnRequest: boolean;
  onScan: ScanHandler | undefined;
  requested: number;
} = { granted: false, grantOnRequest: true, onScan: undefined, requested: 0 };

jest.mock('expo-camera', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    CameraView: (props: { onBarcodeScanned?: ScanHandler; barcodeScannerSettings?: unknown }) => {
      mockCamera.onScan = props.onBarcodeScanned;
      return <View testID="fake-camera" {...{ settings: props.barcodeScannerSettings }} />;
    },
    useCameraPermissions: () => [
      { granted: mockCamera.granted, canAskAgain: true, status: 'undetermined', expires: 'never' },
      async () => {
        mockCamera.requested++;
        mockCamera.granted = mockCamera.grantOnRequest;
        return {
          granted: mockCamera.granted,
          canAskAgain: false,
          status: 'denied',
          expires: 'never',
        };
      },
    ],
  };
});

const mockOpenBrowser = jest.fn(async (_url: string) => ({ type: 'opened' }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (url: string) => mockOpenBrowser(url) }));

const mockShare = jest.fn(async (_json: string, _name: string) => undefined);
jest.mock('@/lib/export-data', () => ({
  shareExportFile: (json: string, name: string) => mockShare(json, name),
}));

// --- helpers --------------------------------------------------------------------------------

const user = { id: 'u1', name: 'Sofie', email: 'sofie@example.com', needsConsent: false };

function fakeAuth(): AuthService & { signOut: jest.Mock } {
  return {
    getSession: jest.fn(async () => user),
    signIn: jest.fn(async () => user),
    signUp: jest.fn(async () => user),
    startDemo: jest.fn(async () => user),
    signOut: jest.fn(async () => undefined),
    getCookie: jest.fn(async () => 'better-auth.session_token=abc'),
    signInSocial: jest.fn(async () => user),
    acceptConsent: jest.fn(async () => user),
  };
}

type Call = { url: string; method: string; body: unknown };
type Route = (call: Call) => { status: number; body?: unknown } | undefined;

function fakeFetch(route: Route) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const call: Call = {
      url: url.replace('https://api.test', ''),
      method: String(init.method),
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    const res = route(call) ?? {
      status: 404,
      body: { error: { code: 'NOT_FOUND', message: 'x' } },
    };
    return new Response(res.body === undefined ? null : JSON.stringify(res.body), {
      status: res.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

function memoryStorage(initial: string | null = null): ThemeStorage & { value: string | null } {
  const s = {
    value: initial,
    get: async () => s.value,
    set: async (v: string) => {
      s.value = v;
    },
  };
  return s;
}

function layout(auth: AuthService, fetchImpl: typeof fetch, storage = memoryStorage()) {
  return function TestLayout() {
    return (
      <ThemeProvider storage={storage}>
        <SessionProvider auth={auth} baseUrl="https://api.test" fetch={fetchImpl}>
          <Slot />
        </SessionProvider>
      </ThemeProvider>
    );
  };
}

const EAN = '5701234567899';
const FOOD_ID = '6f1c1f3e-8c7a-4a43-9d8e-0e1f2a3b4c5d';

function product(overrides: Partial<BarcodeProduct> = {}): BarcodeProduct {
  return {
    barcode: EAN,
    quantity: '450 g',
    complete: true,
    food: {
      id: FOOD_ID,
      name: 'Skyr naturel',
      source: 'off',
      brand: 'Arla',
      category: null,
      per100g: {
        kcal: 63,
        protein: 11,
        carbs: 4,
        fat: 0.2,
        fiber: null,
        sugar: 4,
        salt: 0.1,
      },
      portionUnits: [
        { unit: 'portion', grams: 150 },
        { unit: 'pakke', grams: 450 },
      ],
      isFavorite: false,
    },
    ...overrides,
  };
}

beforeEach(() => {
  mockCamera.granted = false;
  mockCamera.grantOnRequest = true;
  mockCamera.onScan = undefined;
  mockCamera.requested = 0;
  mockOpenBrowser.mockClear();
  mockShare.mockClear();
});

// --- barcode --------------------------------------------------------------------------------

describe('barcode screen', () => {
  async function renderBarcode(route: Route, url = '/barcode?dato=2026-11-20&maaltid=lunch') {
    const { calls, fetchImpl: recorded } = fakeFetch(route);
    // The screen reads the beta switches (GET /api/profile); answered here, not recorded.
    const fetchImpl = (async (url: string, init?: RequestInit) =>
      url.endsWith('/api/profile')
        ? new Response(JSON.stringify({ profile: null }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        : recorded(url, init)) as unknown as typeof fetch;
    await renderRouter(
      { _layout: layout(fakeAuth(), fetchImpl), index: () => null, barcode: BarcodeScreen },
      { initialUrl: url },
    );
    return calls;
  }

  it('rejects an invalid number without calling the API, then looks up and saves one portion', async () => {
    const calls = await renderBarcode((c) => {
      if (c.url === `/api/foods/barcode/${EAN}`) return { status: 200, body: product() };
      if (c.url === '/api/diary/entries') return { status: 201, body: { entries: [] } };
      return undefined;
    });

    await fireEvent.changeText(screen.getByLabelText(da.barcode.manualLabel), '5701234567890');
    await fireEvent.press(screen.getByRole('button', { name: da.barcode.manualSubmit }));
    expect(screen.getByText(da.barcode.invalid)).toBeTruthy();
    expect(calls).toHaveLength(0);

    await fireEvent.changeText(screen.getByLabelText(da.barcode.manualLabel), '570 1234 567899');
    await fireEvent.press(screen.getByRole('button', { name: da.barcode.manualSubmit }));

    expect(await screen.findByText('Skyr naturel')).toBeTruthy();
    expect(screen.getByText('Arla · 450 g')).toBeTruthy();
    expect(screen.getByTestId('n-fiber')).toHaveTextContent(da.barcode.missing);
    // OFF's serving is the default: 1 portion = 150 g.
    expect(screen.getByTestId('barcode-amount-preview')).toHaveTextContent(
      '≈ 150 g · 95 kcal · 16,5 g protein',
    );
    expect(screen.getByRole('radio', { name: da.diary.meals.lunch })).toBeSelected();

    await fireEvent.press(screen.getByRole('button', { name: da.barcode.save }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toEqual({
      url: '/api/diary/entries',
      method: 'POST',
      body: {
        date: '2026-11-20',
        meal: 'lunch',
        items: [
          { foodId: FOOD_ID, grams: 150, unit: 'portion', unitCount: 1, logSource: 'barcode' },
        ],
      },
    });
  });

  it('switches to grams and validates the amount', async () => {
    await renderBarcode((c) =>
      c.url.startsWith('/api/foods/barcode/') ? { status: 200, body: product() } : undefined,
    );
    await fireEvent.changeText(screen.getByLabelText(da.barcode.manualLabel), EAN);
    await fireEvent.press(screen.getByRole('button', { name: da.barcode.manualSubmit }));
    await fireEvent.press(await screen.findByRole('radio', { name: da.barcode.unitNames['g']! }));
    expect(screen.getByLabelText(da.barcode.count)).toHaveDisplayValue('100');
    await fireEvent.changeText(screen.getByLabelText(da.barcode.count), '0');
    expect(screen.getByText(da.barcode.amountInvalid)).toBeTruthy();
    expect(screen.getByRole('button', { name: da.barcode.save })).toBeDisabled();
  });

  it('asks for the camera only on tap and shows guidance plus manual entry when denied', async () => {
    mockCamera.grantOnRequest = false;
    await renderBarcode(() => undefined);
    expect(mockCamera.requested).toBe(0);
    expect(screen.queryByTestId('fake-camera')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: da.barcode.start }));
    expect(await screen.findByText(da.barcode.deniedTitle)).toBeTruthy();
    expect(mockCamera.requested).toBe(1);
    expect(screen.queryByTestId('fake-camera')).toBeNull();
    expect(screen.getByRole('button', { name: da.barcode.openSettings })).toBeTruthy();
    expect(screen.getByLabelText(da.barcode.manualLabel)).toBeTruthy();
  });

  it('scans the four retail formats, ignores junk and shows "not found" from a 404', async () => {
    const calls = await renderBarcode((c) =>
      c.url.startsWith('/api/foods/barcode/')
        ? {
            status: 404,
            body: {
              error: { code: 'NOT_FOUND', message: 'Produktet findes ikke i Open Food Facts.' },
            },
          }
        : undefined,
    );
    await fireEvent.press(screen.getByRole('button', { name: da.barcode.start }));
    const cam = await screen.findByTestId('fake-camera');
    expect(cam.props.settings).toEqual({ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] });

    await act(async () => mockCamera.onScan?.({ data: '123', type: 'ean13' })); // invalid → keep scanning
    expect(calls).toHaveLength(0);
    await act(async () => {
      mockCamera.onScan?.({ data: EAN, type: 'ean13' });
      mockCamera.onScan?.({ data: EAN, type: 'ean13' }); // repeated frames count once
    });

    expect(await screen.findByText(da.barcode.notFoundTitle)).toBeTruthy();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`/api/foods/barcode/${EAN}`);
    expect(screen.getByRole('button', { name: da.barcode.searchManually })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: da.barcode.scanAgain }));
    expect(screen.getByRole('button', { name: da.barcode.start })).toBeTruthy();
  });

  it("shows the server's Danish message for OFF errors and blocks incomplete products", async () => {
    let first = true;
    await renderBarcode((c) => {
      if (!c.url.startsWith('/api/foods/barcode/')) return undefined;
      if (first) {
        first = false;
        return {
          status: 503,
          body: { error: { code: 'OFF_BUSY', message: 'Prøv igen om et øjeblik.' } },
        };
      }
      return { status: 200, body: product({ complete: false }) };
    });
    await fireEvent.changeText(screen.getByLabelText(da.barcode.manualLabel), EAN);
    await fireEvent.press(screen.getByRole('button', { name: da.barcode.manualSubmit }));
    expect(await screen.findByText('Prøv igen om et øjeblik.')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: da.barcode.manualSubmit }));
    expect(await screen.findByText(da.barcode.incomplete)).toBeTruthy();
    expect(screen.queryByRole('button', { name: da.barcode.save })).toBeNull();
  });
});

// --- history --------------------------------------------------------------------------------

describe('history screen', () => {
  const monday = mondayOf(localDateString());

  function week(from: string, target: number | null): HistoryResponse {
    const kcal = [2400, 1800, 0, 0, 0, 0, 0];
    return {
      from,
      to: addIsoDays(from, 6),
      targets: { kcal: target, protein: null },
      days: kcal.map((k, i) => ({
        date: addIsoDays(from, i),
        entryCount: k > 0 ? 3 : 0,
        totals: { kcal: k, protein: k > 0 ? 100 + i : 0, carbs: 0, fat: 0 },
      })),
    };
  }

  it('loads this week, averages over logged days only and shows the table and goal line', async () => {
    const { calls, fetchImpl } = fakeFetch((c) => {
      const from = /from=([\d-]+)/.exec(c.url)?.[1] ?? '';
      return c.url.startsWith('/api/history') ? { status: 200, body: week(from, 2000) } : undefined;
    });
    await renderRouter(
      { _layout: layout(fakeAuth(), fetchImpl), index: () => null, history: HistoryScreen },
      { initialUrl: '/history' },
    );

    expect(await screen.findByTestId('avg-kcal')).toHaveTextContent('2.100');
    expect(calls[0]?.url).toBe(`/api/history?from=${monday}&to=${addIsoDays(monday, 6)}`);
    expect(screen.getByTestId('avg-protein')).toHaveTextContent('100,5');
    expect(screen.getByText(da.history.averageBasis(2))).toBeTruthy();
    expect(screen.getByTestId('target-label')).toHaveTextContent('Dit mål: 2.000 kcal');
    expect(screen.getByTestId('target-line', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getAllByTestId('bar', { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.getAllByTestId('bar-empty', { includeHiddenElements: true })).toHaveLength(5);
    // No shame colours: only a neutral "over målet" for the 2.400 kcal day.
    expect(screen.getAllByText(da.history.overTarget)).toHaveLength(1);
    expect(screen.getAllByText(da.history.notLogged)).toHaveLength(5);

    // "Næste uge" is disabled in the current week; "Forrige uge" loads the week before.
    expect(screen.getByRole('button', { name: da.history.nextWeek })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: da.history.prevWeek }));
    await waitFor(() =>
      expect(calls.at(-1)?.url).toBe(
        `/api/history?from=${addIsoDays(monday, -7)}&to=${addIsoDays(monday, -1)}`,
      ),
    );
    expect(await screen.findByRole('button', { name: da.history.thisWeek })).toBeTruthy();
  });

  it('shows the empty-week hint and no goal line without a target', async () => {
    const empty = (from: string): HistoryResponse => ({
      ...week(from, null),
      days: week(from, null).days.map((d) => ({
        ...d,
        entryCount: 0,
        totals: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
      })),
    });
    const { fetchImpl } = fakeFetch((c) => ({
      status: 200,
      body: empty(/from=([\d-]+)/.exec(c.url)?.[1] ?? monday),
    }));
    await renderRouter(
      { _layout: layout(fakeAuth(), fetchImpl), index: () => null, history: HistoryScreen },
      { initialUrl: '/history' },
    );
    expect(await screen.findByText(da.history.emptyWeek)).toBeTruthy();
    expect(screen.queryByTestId('target-line', { includeHiddenElements: true })).toBeNull();
  });
});

// --- settings -------------------------------------------------------------------------------

describe('settings screen', () => {
  const profile = {
    kcalTarget: 2000,
    proteinGTarget: 120,
    autoSendTranscript: false,
    betaFeatures: [],
  };
  const sources = {
    sources: [{ name: 'fcdb', version: '6.1', doi: null, importedAt: '2026-11-20T10:00:00Z' }],
  };

  function settingsRoute(extra?: Route): Route {
    return (c) => {
      const r = extra?.(c);
      if (r) return r;
      if (c.url === '/api/profile' && c.method === 'GET') return { status: 200, body: { profile } };
      if (c.url === '/api/me/sources') return { status: 200, body: sources };
      return undefined;
    };
  }

  async function renderSettings(route: Route, storage = memoryStorage()) {
    const auth = fakeAuth();
    const { calls, fetchImpl } = fakeFetch(route);
    function ThemeProbe() {
      const { scheme } = useTheme();
      return <Text testID="scheme">{scheme}</Text>;
    }
    function Screen() {
      return (
        <>
          <SettingsScreen />
          <ThemeProbe />
        </>
      );
    }
    await renderRouter(
      {
        _layout: layout(auth, fetchImpl, storage),
        index: () => null,
        goals: () => null,
        settings: Screen,
        'settings/sources': SourcesScreen,
      },
      { initialUrl: '/settings' },
    );
    return { auth, calls, storage };
  }

  it('shows goals and saves "Send automatisk" with PATCH', async () => {
    const { calls } = await renderSettings(
      settingsRoute((c) =>
        c.method === 'PATCH'
          ? {
              status: 200,
              body: { profile: { ...profile, autoSendTranscript: true, betaFeatures: [] } },
            }
          : undefined,
      ),
    );
    expect(await screen.findByText('2.000 kcal pr. dag · 120 g protein pr. dag')).toBeTruthy();

    await fireEvent(screen.getByTestId('auto-send'), 'valueChange', true);
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(da.settings.saved));
    expect(calls.find((c) => c.method === 'PATCH')).toEqual({
      url: '/api/profile',
      method: 'PATCH',
      body: { autoSendTranscript: true },
    });
    expect(screen.getByTestId('auto-send').props.value).toBe(true);
  });

  it('pushes "Kilder og licenser" with the FCDB attribution verbatim and the dataset version', async () => {
    await renderSettings(settingsRoute());
    await fireEvent.press(await screen.findByRole('button', { name: da.settings.sourcesTitle }));
    await waitFor(() => expect(screen).toHavePathname('/settings/sources'));
    expect(await screen.findByText('Importeret version: FCDB 6.1')).toBeTruthy();
    expect(screen.getByTestId('fcdb-attribution')).toHaveTextContent(da.settings.fcdbCitation, {
      exact: false,
    });
    await fireEvent.press(screen.getByRole('link', { name: da.settings.fcdbLicenseRow }));
    expect(mockOpenBrowser).toHaveBeenCalledWith(da.settings.fcdbLicenseUrl);
  });

  it('has a Beta-features section and switches Garmin on with PATCH { betaFeatures }', async () => {
    const { calls } = await renderSettings(
      settingsRoute((c) =>
        c.method === 'PATCH'
          ? { status: 200, body: { profile: { ...profile, betaFeatures: ['garmin'] } } }
          : undefined,
      ),
    );
    expect(await screen.findByText(da.beta.title)).toBeTruthy();
    expect(screen.getByText(da.beta.features.garmin.title)).toBeTruthy();
    expect(screen.getByText(da.beta.features.garmin.description)).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('beta-garmin').props.disabled).toBeFalsy());
    expect(screen.getByTestId('beta-garmin').props.value).toBe(false);

    await fireEvent(screen.getByTestId('beta-garmin'), 'valueChange', true);
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(da.beta.saved));
    expect(calls.find((c) => c.method === 'PATCH')).toEqual({
      url: '/api/profile',
      method: 'PATCH',
      body: { betaFeatures: ['garmin'] },
    });
    expect(screen.getByTestId('beta-garmin').props.value).toBe(true);
  });

  it('springs the switch back and shows the error when saving fails', async () => {
    await renderSettings(
      settingsRoute((c) =>
        c.method === 'PATCH'
          ? {
              status: 400,
              body: {
                error: { code: 'VALIDATION_FAILED', message: 'Indstillingen kunne ikke gemmes.' },
              },
            }
          : undefined,
      ),
    );
    await screen.findByText('2.000 kcal pr. dag · 120 g protein pr. dag');
    await fireEvent(screen.getByTestId('auto-send'), 'valueChange', true);
    expect(await screen.findByText('Indstillingen kunne ikke gemmes.')).toBeTruthy();
    expect(screen.getByTestId('auto-send').props.value).toBe(false);
  });

  it('switches theme for the whole app and remembers the choice on the device', async () => {
    const storage = memoryStorage();
    await renderSettings(settingsRoute(), storage);
    await screen.findByText('2.000 kcal pr. dag · 120 g protein pr. dag');
    expect(screen.getByTestId('scheme')).toHaveTextContent('light');
    await fireEvent.press(screen.getByRole('radio', { name: da.theme.dark }));
    expect(screen.getByTestId('scheme')).toHaveTextContent('dark');
    await waitFor(() => expect(storage.value).toBe('dark'));
    expect(screen.getByRole('radio', { name: da.theme.dark })).toBeSelected();
  });

  it('loads a stored theme on start', async () => {
    await renderSettings(settingsRoute(), memoryStorage('dark'));
    await waitFor(() => expect(screen.getByTestId('scheme')).toHaveTextContent('dark'));
  });

  it('exports the JSON and opens the share sheet with the dated filename', async () => {
    const exported = { format: 'mundfuld-export', version: 1, user: { id: 'u1' } };
    const { calls } = await renderSettings(
      settingsRoute((c) =>
        c.url.startsWith('/api/me/export') ? { status: 200, body: exported } : undefined,
      ),
    );
    await fireEvent.press(await screen.findByRole('button', { name: da.settings.export }));
    await waitFor(() => expect(mockShare).toHaveBeenCalledTimes(1));
    const today = localDateString();
    expect(calls.find((c) => c.url.startsWith('/api/me/export'))?.url).toBe(
      `/api/me/export?dato=${today}`,
    );
    expect(JSON.parse(mockShare.mock.calls[0]![0])).toEqual(exported);
    expect(mockShare.mock.calls[0]![1]).toBe(`mundfuld-data-${today}.json`);
    expect(await screen.findByText(da.settings.exported)).toBeTruthy();
  });

  it('deletes the account only after typing SLET, then signs out locally', async () => {
    const alert = jest.spyOn(RNAlert, 'alert').mockImplementation(() => undefined);
    const { auth, calls } = await renderSettings(
      settingsRoute((c) => (c.method === 'DELETE' ? { status: 204 } : undefined)),
    );
    await fireEvent.press(await screen.findByRole('button', { name: da.settings.deleteAccount }));
    const confirm = await screen.findByRole('button', { name: da.settings.deleteConfirm });
    expect(confirm).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText(da.settings.deleteTypeLabel), 'slet');
    expect(confirm).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText(da.settings.deleteTypeLabel), ' SLET ');
    await fireEvent.press(screen.getByRole('button', { name: da.settings.deleteConfirm }));

    await waitFor(() => expect(auth.signOut).toHaveBeenCalledTimes(1));
    expect(calls.find((c) => c.method === 'DELETE')).toEqual({
      url: '/api/me',
      method: 'DELETE',
      body: { confirm: 'SLET' },
    });
    expect(alert).toHaveBeenCalledWith(da.settings.deleted);
    alert.mockRestore();
  });

  it('opens the privacy page in the browser', async () => {
    await renderSettings(settingsRoute());
    await fireEvent.press(await screen.findByRole('link', { name: da.settings.privacy }));
    expect(mockOpenBrowser).toHaveBeenCalledWith('https://www.mundfuld.app/privatliv');
  });
});
