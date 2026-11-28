import type { FoodCandidate, ParseResult } from '@mundfuld/shared';
import { Slot } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { AccessibilityInfo, Alert as RNAlert } from 'react-native';
import LogScreen from '@/app/log';
import { da } from '@/i18n/da';
import type { AuthService } from '@/lib/auth';
import { SessionProvider } from '@/lib/session';

// Use React Native's FormData (as on the phone), so file parts keep { uri, name, type }.
const RNFormData = require('react-native/Libraries/Network/FormData').default as typeof FormData;
const NodeFormData = globalThis.FormData;
beforeAll(() => {
  globalThis.FormData = RNFormData;
});
afterAll(() => {
  globalThis.FormData = NodeFormData;
});

// --- Native module fakes (no microphone, camera or file system in Jest) ----------------------

const mockRecorder = {
  uri: 'file:///cache/ExpoAudio/tale.m4a' as string | null,
  prepareToRecordAsync: jest.fn(async () => undefined),
  record: jest.fn(),
  stop: jest.fn(async () => undefined),
  // Metering (VOICE_RECORDING.isMeteringEnabled): a steady -20 dBFS.
  getStatus: jest.fn(() => ({ metering: -20 })),
};
const mockAudio = {
  permission: { granted: true, canAskAgain: true },
  status: 'granted' as string,
};
jest.mock('expo-audio', () => ({
  useAudioRecorder: () => mockRecorder,
  requestRecordingPermissionsAsync: jest.fn(async () => mockAudio.permission),
  getRecordingPermissionsAsync: jest.fn(async () => ({
    ...mockAudio.permission,
    status: mockAudio.status,
  })),
  setAudioModeAsync: jest.fn(async () => undefined),
  AudioQuality: { MIN: 0, LOW: 32, MEDIUM: 64, HIGH: 96, MAX: 127 },
  IOSOutputFormat: { MPEG4AAC: 'aac ' },
}));

const mockPicker = {
  cameraPermission: { granted: true, canAskAgain: true },
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
};
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => mockPicker.cameraPermission),
  launchCameraAsync: (...a: unknown[]) => mockPicker.launchCameraAsync(...a),
  launchImageLibraryAsync: (...a: unknown[]) => mockPicker.launchImageLibraryAsync(...a),
}));

type FakeRef = {
  width: number;
  height: number;
  saveAsync: jest.Mock;
};
const mockManip = {
  resize: jest.fn(),
  saveAsync: jest.fn(),
};
function mockImageRef(width: number, height: number): FakeRef {
  return {
    width,
    height,
    saveAsync: jest.fn(async (opts: unknown) => {
      mockManip.saveAsync(opts);
      return { uri: 'file:///cache/ImageManipulator/small.jpg', width, height };
    }),
  };
}
jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: {
    manipulate: (source: unknown) => {
      // First call: the picked file (4000 × 3000). Second: the decoded image, resized.
      let size = { width: 4000, height: 3000 };
      return {
        resize(target: { width?: number; height?: number }) {
          mockManip.resize(target);
          size = { width: 1568, height: 1176 };
          return this;
        },
        renderAsync: async () => {
          void source;
          return mockImageRef(size.width, size.height);
        },
      };
    },
  },
  SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
}));

const mockFiles = { sizes: {} as Record<string, number>, deleted: [] as string[] };
jest.mock('expo-file-system', () => ({
  File: class {
    path: string;
    constructor(path: string) {
      this.path = path;
    }
    get size() {
      return mockFiles.sizes[this.path] ?? 1000;
    }
    get exists() {
      return true;
    }
    delete() {
      mockFiles.deleted.push(this.path);
    }
  },
}));

// --- Test data ---------------------------------------------------------------------------

const rugbroed: FoodCandidate = {
  foodId: '6f1c1f3e-8c7a-4a43-9d8e-0e1f2a3b4c5d',
  name: 'Rugbrød, fuldkorn',
  source: 'fcdb',
  score: 0.9,
  per100g: { kcal: 210, protein: 6, carbs: 38, fat: 2 },
  computed: { kcal: 189, protein: 5.4, carbs: 34.2, fat: 1.8 },
};
const franskbroed: FoodCandidate = {
  ...rugbroed,
  foodId: '7a1c1f3e-8c7a-4a43-9d8e-0e1f2a3b4c5d',
  name: 'Franskbrød',
  per100g: { kcal: 260, protein: 8, carbs: 50, fat: 3 },
};
const aiRequestId = '0b9a8c7d-1e2f-4a3b-8c9d-0e1f2a3b4c5d';
const parse: ParseResult = {
  aiRequestId,
  items: [
    {
      aiName: 'rugbrød',
      quantity: { grams: 90, unit: 'skive', unitCount: 2 },
      aiConfidence: 'medium',
      match: rugbroed,
      alternatives: [franskbroed],
      needsReview: true,
    },
    {
      aiName: 'frikadelle',
      quantity: { grams: 120 },
      aiConfidence: 'medium',
      match: null,
      alternatives: [],
      needsReview: true,
    },
  ],
  skipped: [],
};

type Call = { url: string; method: string; body: unknown };
type Route = (call: Call) => { status: number; body: unknown } | undefined;

/** A fake fetch that records calls; multipart bodies are turned into a { field: value } map. */
function fakeServer(route: Route = () => undefined) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const body =
      init.body instanceof FormData
        ? formFields(init.body)
        : init.body
          ? JSON.parse(String(init.body))
          : undefined;
    const call = { url: url.replace('https://api.test', ''), method: init.method ?? 'GET', body };
    calls.push(call);
    const custom = route(call);
    const res =
      custom ??
      (call.url === '/api/profile'
        ? {
            status: 200,
            body: {
              profile: {
                kcalTarget: null,
                proteinGTarget: null,
                autoSendTranscript: false,
                betaFeatures: [],
              },
            },
          }
        : call.url === '/api/log/transcribe'
          ? { status: 200, body: { transcript: 'to rugbrød og en frikadelle', aiRequestId } }
          : call.url === '/api/log/parse'
            ? { status: 200, body: parse }
            : call.url.startsWith('/api/foods/')
              ? {
                  status: 200,
                  body: {
                    id: rugbroed.foodId,
                    name: rugbroed.name,
                    source: 'fcdb',
                    brand: null,
                    category: null,
                    per100g: { ...rugbroed.per100g, fiber: null, sugar: null, salt: null },
                    portionUnits: [{ unit: 'skive', grams: 45 }],
                    isFavorite: false,
                  },
                }
              : { status: 201, body: { entries: [] } });
    return new Response(JSON.stringify(res.body), {
      status: res.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl, of: (url: string) => calls.filter((c) => c.url === url) };
}

/** RN's FormData keeps the parts; file parts are the { uri, name, type } objects. */
function formFields(form: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const parts = (
    form as unknown as {
      getParts?: () => {
        fieldName: string;
        string?: string;
        uri?: string;
        name?: string;
        type?: string;
      }[];
    }
  ).getParts?.();
  if (parts) {
    for (const p of parts) {
      out[p.fieldName] = p.uri ? { uri: p.uri, name: p.name, type: p.type } : p.string;
    }
    return out;
  }
  // Node's FormData (if RN's is not installed): only the text fields survive.
  form.forEach((v, k) => {
    out[k] = v;
  });
  return out;
}

const auth: AuthService = {
  getSession: async () => ({
    id: 'u1',
    name: 'Sofie',
    email: 'sofie@example.com',
    needsConsent: false,
  }),
  signIn: async () => ({
    id: 'u1',
    name: 'Sofie',
    email: 'sofie@example.com',
    needsConsent: false,
  }),
  signUp: async () => ({
    id: 'u1',
    name: 'Sofie',
    email: 'sofie@example.com',
    needsConsent: false,
  }),
  startDemo: async () => ({
    id: 'u1',
    name: 'Sofie',
    email: 'sofie@example.com',
    needsConsent: false,
  }),
  signOut: async () => undefined,
  getCookie: async () => 'better-auth.session_token=abc',
  signInSocial: async () => ({
    id: 'u1',
    name: 'Sofie',
    email: 'sofie@example.com',
    needsConsent: false,
  }),
  acceptConsent: async () => ({
    id: 'u1',
    name: 'Sofie',
    email: 'sofie@example.com',
    needsConsent: false,
  }),
};

async function open(fetchImpl: typeof fetch) {
  function Layout() {
    return (
      <SessionProvider auth={auth} baseUrl="https://api.test" fetch={fetchImpl}>
        <Slot />
      </SessionProvider>
    );
  }
  await renderRouter(
    { _layout: Layout, index: () => null, log: LogScreen, pick: () => null },
    { initialUrl: '/log?mode=text' },
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  // Fake timers also move Date.now, which the recorder uses for the elapsed time.
  jest.useFakeTimers();
  mockRecorder.uri = 'file:///cache/ExpoAudio/tale.m4a';
  mockAudio.permission = { granted: true, canAskAgain: true };
  mockAudio.status = 'granted';
  mockPicker.cameraPermission = { granted: true, canAskAgain: true };
  mockPicker.launchCameraAsync.mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///cache/ImagePicker/camera.jpg', width: 4000, height: 3000 }],
  });
  mockPicker.launchImageLibraryAsync.mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///cache/ImagePicker/gallery.jpg', width: 4000, height: 3000 }],
  });
  mockFiles.sizes = {};
  mockFiles.deleted = [];
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function recordFor(ms: number, startLabel: string, stopLabel: string) {
  await fireEvent.press(screen.getByRole('button', { name: startLabel }));
  await screen.findByRole('button', { name: stopLabel });
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
  await fireEvent.press(screen.getByRole('button', { name: stopLabel }));
}

describe('"Tal"', () => {
  it('records m4a, transcribes, lets the user edit, parses with aiRequestId and saves as voice', async () => {
    const server = fakeServer();
    await open(server.fetchImpl);
    await fireEvent.press(screen.getByRole('tab', { name: da.aiLog.tabs.voice }));

    await recordFor(3000, da.aiLog.voice.start, da.aiLog.voice.stop);
    expect(mockRecorder.record).toHaveBeenCalledWith({ forDuration: 61 });

    const field = await screen.findByLabelText(da.aiLog.voice.transcriptLabel);
    expect(server.of('/api/log/transcribe')).toHaveLength(1);
    expect(server.of('/api/log/transcribe')[0]?.body).toMatchObject({
      audio: { uri: 'file:///cache/ExpoAudio/tale.m4a', name: 'tale.m4a', type: 'audio/mp4' },
    });
    // The recording is deleted as soon as the server has transcribed it.
    expect(mockFiles.deleted).toContain('file:///cache/ExpoAudio/tale.m4a');

    await fireEvent.changeText(field, 'to rugbrød');
    await fireEvent.press(screen.getByRole('button', { name: da.aiLog.voice.find }));
    expect(await screen.findByText('Rugbrød, fuldkorn')).toBeTruthy();
    expect(server.of('/api/log/parse')[0]?.body).toMatchObject({ text: 'to rugbrød', aiRequestId });

    await fireEvent.press(screen.getByRole('button', { name: da.review.save }));
    await waitFor(() => expect(server.of('/api/diary/entries')).toHaveLength(1));
    expect(server.of('/api/diary/entries')[0]?.body).toMatchObject({
      aiRequestId,
      items: [{ foodId: rugbroed.foodId, grams: 90, logSource: 'voice' }],
    });
  });

  it('goes straight to the review when "Send automatisk" is on', async () => {
    const server = fakeServer((c) =>
      c.url === '/api/profile'
        ? {
            status: 200,
            body: {
              profile: {
                kcalTarget: null,
                proteinGTarget: null,
                autoSendTranscript: true,
                betaFeatures: [],
              },
            },
          }
        : undefined,
    );
    await open(server.fetchImpl);
    await waitFor(() => expect(server.of('/api/profile').length).toBeGreaterThan(0));
    const before = server.of('/api/profile').length;
    await fireEvent.press(screen.getByRole('tab', { name: da.aiLog.tabs.voice }));
    // The voice panel loads "Send automatisk" itself.
    await waitFor(() => expect(server.of('/api/profile').length).toBeGreaterThan(before));
    await recordFor(2000, da.aiLog.voice.start, da.aiLog.voice.stop);
    expect(await screen.findByText('Rugbrød, fuldkorn')).toBeTruthy();
    expect(server.of('/api/log/parse')[0]?.body).toMatchObject({
      text: 'to rugbrød og en frikadelle',
      aiRequestId,
    });
  });

  it('shows a live level meter while recording and one progress indicator while parsing', async () => {
    const server = fakeServer();
    await open(server.fetchImpl);
    await fireEvent.press(screen.getByRole('tab', { name: da.aiLog.tabs.voice }));
    await fireEvent.press(screen.getByRole('button', { name: da.aiLog.voice.start }));
    await screen.findByRole('button', { name: da.aiLog.voice.stop });
    await act(async () => {
      jest.advanceTimersByTime(1500);
    });
    expect(screen.getByTestId('level-meter', { includeHiddenElements: true })).toBeTruthy();
    expect(mockRecorder.getStatus).toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: da.aiLog.voice.stop }));
    await screen.findByLabelText(da.aiLog.voice.transcriptLabel);
    expect(screen.queryByTestId('level-meter', { includeHiddenElements: true })).toBeNull();
    // The step is read aloud (iOS has no live regions).
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await fireEvent.press(screen.getByRole('button', { name: da.aiLog.voice.find }));
    await waitFor(() => expect(announce).toHaveBeenCalledWith(da.aiLog.steps.matching));
  });

  it('explains the microphone only before the first permission prompt', async () => {
    mockAudio.status = 'undetermined';
    await open(fakeServer().fetchImpl);
    await fireEvent.press(screen.getByRole('tab', { name: da.aiLog.tabs.voice }));
    expect(await screen.findByText(da.aiLog.voice.micExplain)).toBeTruthy();
  });

  it('hides the microphone explainer once the permission was answered', async () => {
    await open(fakeServer().fetchImpl);
    await fireEvent.press(screen.getByRole('tab', { name: da.aiLog.tabs.voice }));
    await screen.findByRole('button', { name: da.aiLog.voice.start });
    await act(async () => undefined);
    expect(screen.queryByText(da.aiLog.voice.micExplain)).toBeNull();
  });

  it('stops by itself after 60 seconds', async () => {
    const server = fakeServer();
    await open(server.fetchImpl);
    await fireEvent.press(screen.getByRole('tab', { name: da.aiLog.tabs.voice }));
    await fireEvent.press(screen.getByRole('button', { name: da.aiLog.voice.start }));
    await screen.findByRole('button', { name: da.aiLog.voice.stop });
    expect(screen.getByTestId('timer')).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    await waitFor(() => expect(mockRecorder.stop).toHaveBeenCalled());
    expect(await screen.findByLabelText(da.aiLog.voice.transcriptLabel)).toBeTruthy();
  });

  it('explains a denied microphone and offers the settings and "Skriv i stedet"', async () => {
    mockAudio.permission = { granted: false, canAskAgain: false };
    const server = fakeServer();
    await open(server.fetchImpl);
    await fireEvent.press(screen.getByRole('tab', { name: da.aiLog.tabs.voice }));
    await fireEvent.press(screen.getByRole('button', { name: da.aiLog.voice.start }));
    expect(await screen.findByText(da.aiLog.voice.deniedTitle)).toBeTruthy();
    expect(screen.getByRole('button', { name: da.aiLog.openSettings })).toBeTruthy();
    expect(mockRecorder.record).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: da.aiLog.voice.writeInstead }));
    expect(await screen.findByLabelText(da.log.textLabel)).toBeTruthy();
  });

  it("shows the server's Danish message and offers to record again on EMPTY_TRANSCRIPT", async () => {
    const server = fakeServer((c) =>
      c.url === '/api/log/transcribe'
        ? {
            status: 422,
            body: { error: { code: 'EMPTY_TRANSCRIPT', message: 'Vi hørte ikke noget.' } },
          }
        : undefined,
    );
    await open(server.fetchImpl);
    await fireEvent.press(screen.getByRole('tab', { name: da.aiLog.tabs.voice }));
    await recordFor(2000, da.aiLog.voice.start, da.aiLog.voice.stop);
    expect(await screen.findByText('Vi hørte ikke noget.')).toBeTruthy();
    expect(screen.getByRole('button', { name: da.aiLog.voice.recordAgain })).toBeTruthy();
  });
});

describe('"Billede"', () => {
  it('scales the photo to 1568 px JPEG 0.8, sends one multipart call and saves as photo', async () => {
    const server = fakeServer();
    await open(server.fetchImpl);
    await fireEvent.press(screen.getByRole('tab', { name: da.aiLog.tabs.photo }));
    // Foto opens the camera directly and sends the photo as soon as it is ready.
    expect(await screen.findByText('Rugbrød, fuldkorn')).toBeTruthy();
    expect(mockPicker.launchCameraAsync).toHaveBeenCalledTimes(1);
    expect(mockManip.resize).toHaveBeenCalledWith({ width: 1568 });
    expect(mockManip.saveAsync).toHaveBeenCalledWith({ format: 'jpeg', compress: 0.8 });
    expect(mockFiles.deleted).toContain('file:///cache/ImagePicker/camera.jpg');
    const sent = server.of('/api/log/parse');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toMatchObject({
      image: {
        uri: 'file:///cache/ImageManipulator/small.jpg',
        name: 'billede.jpg',
        type: 'image/jpeg',
      },
    });
    expect(sent[0]?.body).not.toHaveProperty('audio');

    await fireEvent.press(screen.getByRole('button', { name: da.review.save }));
    await waitFor(() => expect(server.of('/api/diary/entries')).toHaveLength(1));
    expect(server.of('/api/diary/entries')[0]?.body).toMatchObject({
      items: [{ logSource: 'photo' }],
    });
  });

  it('shows the camera-denied help and can pick from the library instead', async () => {
    mockPicker.cameraPermission = { granted: false, canAskAgain: false };
    const server = fakeServer();
    await open(server.fetchImpl);
    await fireEvent.press(screen.getByRole('tab', { name: da.aiLog.tabs.photo }));
    await fireEvent.press(screen.getByRole('button', { name: da.aiLog.photo.takePhoto }));
    expect(await screen.findByText(da.aiLog.photo.cameraDeniedTitle)).toBeTruthy();
    expect(mockPicker.launchCameraAsync).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: da.aiLog.openSettings })).toBeTruthy();
    const choose = screen.getAllByRole('button', { name: da.aiLog.photo.choosePhoto });
    await fireEvent.press(choose[choose.length - 1]!);
    expect(await screen.findByText('Rugbrød, fuldkorn')).toBeTruthy();
  });

  it("shows the server's message for a 413", async () => {
    mockPicker.launchCameraAsync.mockResolvedValueOnce({ canceled: true, assets: null });
    const server = fakeServer((c) =>
      c.url === '/api/log/parse'
        ? {
            status: 413,
            body: { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Filen er for stor.' } },
          }
        : undefined,
    );
    await open(server.fetchImpl);
    await fireEvent.press(screen.getByRole('tab', { name: da.aiLog.tabs.photo }));
    await fireEvent.press(await screen.findByRole('button', { name: da.aiLog.photo.choosePhoto }));
    expect(await screen.findByText('Filen er for stor.')).toBeTruthy();
    // The link under the photo and the action in the error box.
    expect(screen.getAllByRole('button', { name: da.aiLog.photo.changePhoto })).toHaveLength(2);
  });
});

describe('"Billede + tale"', () => {
  it('sends the photo and the comment in one call and saves as photo_voice', async () => {
    mockPicker.launchCameraAsync.mockResolvedValueOnce({ canceled: true, assets: null });
    const server = fakeServer();
    await open(server.fetchImpl);
    await fireEvent.press(screen.getByRole('tab', { name: da.aiLog.tabs.photoVoice }));
    await fireEvent.press(await screen.findByRole('button', { name: da.aiLog.photo.choosePhoto }));
    await screen.findByLabelText(da.aiLog.photo.preview);

    await recordFor(4000, da.aiLog.photo.recordComment, da.aiLog.photo.stopComment);
    expect(await screen.findByText('Rugbrød, fuldkorn')).toBeTruthy();
    const sent = server.of('/api/log/parse');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toMatchObject({
      image: { name: 'billede.jpg', type: 'image/jpeg' },
      audio: { uri: 'file:///cache/ExpoAudio/tale.m4a', name: 'tale.m4a', type: 'audio/mp4' },
    });
    expect(server.of('/api/log/transcribe')).toHaveLength(0);

    await fireEvent.press(screen.getByRole('button', { name: da.review.save }));
    await waitFor(() => expect(server.of('/api/diary/entries')).toHaveLength(1));
    expect(server.of('/api/diary/entries')[0]?.body).toMatchObject({
      items: [{ logSource: 'photo_voice' }],
    });
  });

  it('"Find maden uden kommentar" sends only the photo and saves as photo', async () => {
    const server = fakeServer();
    await open(server.fetchImpl);
    await fireEvent.press(screen.getByRole('tab', { name: da.aiLog.tabs.photoVoice }));
    await fireEvent.press(
      await screen.findByRole('button', { name: da.aiLog.photo.sendWithoutComment }),
    );
    expect(await screen.findByText('Rugbrød, fuldkorn')).toBeTruthy();
    expect(server.of('/api/log/parse')[0]?.body).not.toHaveProperty('audio');
    await fireEvent.press(screen.getByRole('button', { name: da.review.save }));
    await waitFor(() => expect(server.of('/api/diary/entries')).toHaveLength(1));
    expect(server.of('/api/diary/entries')[0]?.body).toMatchObject({
      items: [{ logSource: 'photo' }],
    });
  });

  it('refuses a photo + comment over 4.3 MB before calling the server', async () => {
    mockFiles.sizes['file:///cache/ImageManipulator/small.jpg'] = 3_000_000;
    mockFiles.sizes['file:///cache/ExpoAudio/tale.m4a'] = 1_400_000;
    const server = fakeServer();
    await open(server.fetchImpl);
    await fireEvent.press(screen.getByRole('tab', { name: da.aiLog.tabs.photoVoice }));
    await screen.findByLabelText(da.aiLog.photo.preview);
    await recordFor(4000, da.aiLog.photo.recordComment, da.aiLog.photo.stopComment);
    expect(await screen.findByText(da.aiLog.photo.together)).toBeTruthy();
    expect(server.of('/api/log/parse')).toHaveLength(0);
  });
});

describe('review', () => {
  async function toReview(server: ReturnType<typeof fakeServer>) {
    await open(server.fetchImpl);
    await fireEvent.changeText(
      screen.getByLabelText(da.log.textLabel),
      'to rugbrød og en frikadelle',
    );
    await fireEvent.press(screen.getByRole('button', { name: da.log.submit }));
    await screen.findByText('Rugbrød, fuldkorn');
  }

  it("edits the amount with the food's units, swaps a candidate, removes a row and saves", async () => {
    const server = fakeServer();
    await toReview(server);
    expect(screen.getByText(da.review.unmatched(1))).toBeTruthy();
    // The screen title and the badge on the uncertain row say the same.
    expect(screen.getAllByText(da.review.needsReview)).toHaveLength(2);

    // Amount: 2 skiver → 3 skiver (45 g each) = 135 g.
    await fireEvent.press(
      screen.getByRole('button', { name: da.aiLog.review.editAmountLabel('Rugbrød, fuldkorn') }),
    );
    const count = await screen.findByTestId('amount-count');
    expect(server.of(`/api/foods/${rugbroed.foodId}`)).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: da.aiLog.amount.more }));
    await fireEvent.press(screen.getByRole('button', { name: da.aiLog.amount.more }));
    expect(count.props.value).toBe('3');
    expect(screen.getByText('3 skiver ≈ 135 g')).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('button', { name: da.aiLog.review.doneAmountLabel('Rugbrød, fuldkorn') }),
    );

    // Remove the row without a match.
    await fireEvent.press(
      screen.getByRole('button', { name: da.review.deleteLabel('frikadelle') }),
    );
    expect(screen.queryByText(da.review.unmatched(1))).toBeNull();

    // Swap to the alternative: keeps the grams, drops the unit.
    await fireEvent.press(
      screen.getByRole('button', { name: da.aiLog.review.showAlternatives('Rugbrød, fuldkorn') }),
    );
    await fireEvent.press(screen.getByRole('button', { name: /^Franskbrød/ }));
    expect(screen.getByText('135 g')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: da.review.save }));
    await waitFor(() => expect(server.of('/api/diary/entries')).toHaveLength(1));
    expect(server.of('/api/diary/entries')[0]?.body).toMatchObject({
      aiRequestId,
      items: [
        { foodId: franskbroed.foodId, grams: 135, unit: null, unitCount: null, logSource: 'text' },
      ],
    });
  });

  it('flags the row without a match, picks the meal next to Save and has the footnote', async () => {
    const server = fakeServer();
    await toReview(server);
    expect(screen.getByTestId('no-match-row')).toBeTruthy();
    expect(screen.getByTestId('needs-review')).toBeTruthy();
    expect(screen.getByText('189 kcal')).toBeTruthy();
    expect(screen.getByText(da.review.footnote)).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: da.diary.meals.snack }));
    expect(screen.getByRole('radio', { name: da.diary.meals.snack })).toBeSelected();
    await fireEvent.press(screen.getByRole('button', { name: da.review.save }));
    await waitFor(() => expect(server.of('/api/diary/entries')).toHaveLength(1));
    expect(server.of('/api/diary/entries')[0]?.body).toMatchObject({ meal: 'snack' });
  });

  it('"Start forfra" asks with the same "Kassér listen?" dialog before it throws the list away', async () => {
    const answers: string[] = [];
    const alert = jest.spyOn(RNAlert, 'alert').mockImplementation((_t, _m, buttons) => {
      // First time: "Fortsæt" (cancel). Second time: the destructive "Kassér".
      const b = buttons?.[answers.length === 0 ? 0 : 1];
      answers.push(b?.text ?? '');
      b?.onPress?.();
    });
    await toReview(fakeServer());
    await fireEvent.press(screen.getByRole('button', { name: da.log.startOver }));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0]?.slice(0, 2)).toEqual([da.log.discardTitle, da.log.discardMessage]);
    expect(answers[0]).toBe(da.log.keepEditing);
    expect(screen.getByText('Rugbrød, fuldkorn')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: da.log.startOver }));
    expect(answers[1]).toBe(da.log.discard);
    expect(await screen.findByLabelText(da.log.textLabel)).toBeTruthy();
    expect(screen.queryByText('Rugbrød, fuldkorn')).toBeNull();
    alert.mockRestore();
  });

  it('does not guard an emptied list, and "Luk" goes back to the diary', async () => {
    const alert = jest.spyOn(RNAlert, 'alert').mockImplementation(() => undefined);
    await toReview(fakeServer());
    await fireEvent.press(
      screen.getByRole('button', { name: da.review.deleteLabel('frikadelle') }),
    );
    await fireEvent.press(
      screen.getByRole('button', { name: da.review.deleteLabel('Rugbrød, fuldkorn') }),
    );
    expect(await screen.findByText(da.aiLog.review.allRemovedTitle)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: da.common.close }));
    await waitFor(() => expect(screen).toHavePathname('/'));
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it('asks "Kassér listen?" before leaving an unsaved review, and leaves on "Kassér"', async () => {
    const { router } = jest.requireActual<typeof import('expo-router')>('expo-router');
    const alert = jest.spyOn(RNAlert, 'alert').mockImplementation(() => undefined);
    await toReview(fakeServer());
    await act(async () => {
      router.replace('/');
    });
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0]?.[0]).toBe(da.log.discardTitle);
    // Still on the review.
    expect(screen.getByText('Rugbrød, fuldkorn')).toBeTruthy();
    const buttons = alert.mock.calls[0]?.[2] ?? [];
    expect(buttons.map((b) => b.text)).toEqual([da.log.keepEditing, da.log.discard]);
    await act(async () => {
      buttons[1]?.onPress?.();
    });
    await waitFor(() => expect(screen).toHavePathname('/'));
  });

  it('shows the skipped message when everything was skipped', async () => {
    const server = fakeServer((c) =>
      c.url === '/api/log/parse'
        ? {
            status: 200,
            body: {
              aiRequestId,
              items: [],
              skipped: [{ aiName: 'kartofler', grams: 5000, reason: 'grams_out_of_range' }],
            },
          }
        : undefined,
    );
    await open(server.fetchImpl);
    await fireEvent.changeText(screen.getByLabelText(da.log.textLabel), '5 kg kartofler');
    await fireEvent.press(screen.getByRole('button', { name: da.log.submit }));
    expect(await screen.findByText(da.aiLog.review.skippedTitle)).toBeTruthy();
    expect(screen.getByText(/^Vi har ikke taget 5 kg kartofler med/)).toBeTruthy();
  });
});

describe('"Søg selv" from the review', () => {
  it('opens the search in pick mode for a row and for a new row', async () => {
    const { isPicking, cancelPick } =
      jest.requireActual<typeof import('@/lib/pick-store')>('@/lib/pick-store');
    await open(fakeServer().fetchImpl);
    await fireEvent.changeText(
      screen.getByLabelText(da.log.textLabel),
      'to rugbrød og en frikadelle',
    );
    await fireEvent.press(screen.getByRole('button', { name: da.log.submit }));
    await screen.findByText('Rugbrød, fuldkorn');
    // The row without a match shows its alternatives panel, with "Søg selv".
    await fireEvent.press(screen.getAllByRole('button', { name: da.aiLog.review.searchSelf })[0]!);
    expect(isPicking()).toBe(true);
    expect(screen).toHavePathnameWithParams('/pick');
    cancelPick();
  });
});
