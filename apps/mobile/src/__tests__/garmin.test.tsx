import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import DiaryScreen from '@/app/(tabs)/(diary)/index';
import { da } from '@/i18n/da';
import { formatDayDa, localDateString } from '@/lib/format';
import { type Routes, dayWith, entry, fakeFetch, layoutWith } from '@/test-utils/fake-api';
import { RUN_SUMMARY, runFitBytes } from '@/test-utils/fit';

// The system file picker and the file read are native; the bytes are a real FIT file.
const mockPicked: { bytes: Uint8Array | null } = { bytes: null };
jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(async () =>
    mockPicked.bytes
      ? {
          canceled: false,
          assets: [{ uri: 'file:///cache/run.fit', name: 'run.fit', size: 402 }],
        }
      : { canceled: true, assets: null },
  ),
}));
jest.mock('expo-file-system', () => ({
  File: class {
    async arrayBuffer() {
      const b = mockPicked.bytes ?? new Uint8Array();
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    }
    delete() {}
  },
}));

const today = localDateString();
const run = {
  id: '0d7e6f10-1a2b-4c3d-8e4f-5a6b7c8d9e01',
  date: today,
  startedAt: `${today}T06:30:00.000Z`,
  sport: 'running',
  durationS: 2712,
  kcal: 450,
  source: 'demo',
};

function routes(betaFeatures: string[], extra: Routes = {}): Routes {
  return {
    'GET /api/diary': (c: { path: string }) => {
      const date = new URLSearchParams(c.path.split('?')[1]).get('date') ?? today;
      return dayWith(date, date === today ? [entry] : []);
    },
    'GET /api/profile': {
      profile: { kcalTarget: 2000, proteinGTarget: 90, autoSendTranscript: false, betaFeatures },
    },
    'GET /api/activities': { date: today, activities: [run], burnedKcal: 450 },
    ...extra,
  };
}

async function renderDiary(r: Routes) {
  const { fetchImpl, calls } = fakeFetch(r);
  await renderRouter(
    {
      _layout: layoutWith(fetchImpl),
      index: DiaryScreen,
      search: () => null,
      goals: () => null,
      log: () => null,
    },
    { initialUrl: '/' },
  );
  return calls;
}

describe('Garmin activity in the diary (beta)', () => {
  beforeEach(() => {
    mockPicked.bytes = null;
  });

  it('shows no activity section and asks for no activities when the beta is off', async () => {
    const calls = await renderDiary(routes([]));
    await screen.findByText('Rugbrød, fuldkorn');
    await waitFor(() => expect(calls.some((c) => c.path === '/api/profile')).toBe(true));
    expect(screen.queryByTestId('activity')).toBeNull();
    expect(calls.some((c) => c.path.startsWith('/api/activities'))).toBe(false);
    expect(screen.getByTestId('kcal-total')).toHaveTextContent('1.811');
  });

  it('lists activities and shows target + burned on the plate', async () => {
    await renderDiary(routes(['garmin']));
    expect(await screen.findByText('Løb')).toBeTruthy();
    expect(screen.getByText(`45 min · ${da.activity.demo}`)).toBeTruthy();
    // 2.000 + 450 − 189 eaten = 2.261 left.
    await waitFor(() => expect(screen.getByTestId('kcal-total')).toHaveTextContent('2.261'));
    expect(screen.getByTestId('goal-kcal')).toHaveTextContent('2.000 + 450 forbrændt');
  });

  it('reads a real .FIT file on the phone and posts only the summary', async () => {
    mockPicked.bytes = runFitBytes();
    const calls = await renderDiary(
      routes(['garmin'], {
        'POST /api/activities': (c: { body: { activities: { date: string }[] } }) => ({
          added: c.body.activities.map((a, i) => ({
            ...a,
            id: `0d7e6f10-1a2b-4c3d-8e4f-5a6b7c8d9e1${i}`,
            source: 'fit',
          })),
          duplicates: 0,
        }),
      }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: da.activity.upload }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path === '/api/activities')).toBe(true),
    );
    const post = calls.find((c) => c.method === 'POST' && c.path === '/api/activities');
    expect(post?.body).toEqual({ activities: [RUN_SUMMARY] });
    expect(JSON.stringify(post?.body)).not.toMatch(/position|heart/i);
    expect(await screen.findByText(da.activity.addedOn(1, formatDayDa('2026-11-22')))).toBeTruthy();
  });

  it('shows a Danish message for a file that is not a FIT file', async () => {
    mockPicked.bytes = new TextEncoder().encode('hej');
    const calls = await renderDiary(routes(['garmin']));
    await fireEvent.press(await screen.findByRole('button', { name: da.activity.upload }));
    expect(await screen.findByText(da.activity.errors.NOT_FIT)).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('removes an activity', async () => {
    const calls = await renderDiary(
      routes(['garmin'], { [`DELETE /api/activities/${run.id}`]: 204 }),
    );
    await fireEvent.press(
      await screen.findByRole('button', { name: da.activity.removeLabel('Løb') }),
    );
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'DELETE' && c.path.endsWith(run.id))).toBe(true),
    );
    expect(await screen.findByText(da.activity.removed)).toBeTruthy();
  });
});
