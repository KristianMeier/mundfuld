import type { ParseResult } from '@mundfuld/shared';
import { renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';
import EntrySheet from '@/app/entry';
import GoalsScreen from '@/app/goals';
import { ListGroup, ListRow, Loading } from '@/components/ui';
import { da } from '@/i18n/da';
import { createDiaryCache, memoryStorage, setDiaryCache } from '@/lib/diary-cache';
import { ReviewView } from '@/log/review-view';
import {
  ENTRY_ID,
  RUGBROED_ID,
  type Routes,
  dayWith,
  entry,
  fakeFetch,
  layoutWith,
  rugbroedDetail,
} from '@/test-utils/fake-api';

// Dynamic Type: tests switch the accessibility text sizes on with mockLarge.on.
const mockLarge = { on: false };
jest.mock('@/lib/use-large-text', () => ({ useLargeText: () => mockLarge.on }));

afterEach(() => {
  mockLarge.on = false;
  setDiaryCache(null);
});

async function render(
  r: Routes,
  screens: Record<string, () => React.ReactElement | null>,
  url: string,
  /** Holds a response back until the promise resolves (path prefix → gate). */
  gate?: { path: string; until: Promise<void> },
) {
  const { fetchImpl, calls } = fakeFetch(r);
  const gated = (async (u: string, init?: RequestInit) => {
    if (gate && u.includes(gate.path)) await gate.until;
    return fetchImpl(u, init);
  }) as unknown as typeof fetch;
  await renderRouter(
    { _layout: layoutWith(gated), index: () => null, ...screens },
    {
      initialUrl: url,
    },
  );
  return calls;
}

describe('"Ret mængde" (entry sheet)', () => {
  it('shows the cached entry at once – no spinner, no diary request – then the units', async () => {
    const cache = createDiaryCache(memoryStorage());
    cache.set('u1', dayWith('2026-11-27', [entry]), '2026-11-28');
    setDiaryCache(cache);
    let release: () => void = () => undefined;
    const detail = new Promise<void>((r) => {
      release = r;
    });
    const calls = await render(
      { [`GET /api/foods/${RUGBROED_ID}`]: rugbroedDetail },
      { entry: EntrySheet },
      `/entry?id=${ENTRY_ID}&dato=2026-11-27`,
      { path: `/api/foods/${RUGBROED_ID}`, until: detail },
    );
    expect(await screen.findByText(entry.foodName)).toBeTruthy();
    expect(screen.getByText('2 skiver · 90 g')).toBeTruthy();
    expect(screen.getByRole('button', { name: da.diaryNav.edit.delete })).toBeTruthy();
    expect(screen.getByRole('radio', { name: da.diary.meals.breakfast })).toBeSelected();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByTestId('units-loading')).toBeTruthy();
    release();
    expect(await screen.findByLabelText(da.search.count)).toBeTruthy();
    expect(calls.some((c) => c.path.startsWith('/api/diary'))).toBe(false);
  });

  it('falls back to the day from the API when the cache does not have it', async () => {
    setDiaryCache(createDiaryCache(memoryStorage()));
    const calls = await render(
      {
        'GET /api/diary': dayWith('2026-11-27', [entry]),
        [`GET /api/foods/${RUGBROED_ID}`]: rugbroedDetail,
      },
      { entry: EntrySheet },
      `/entry?id=${ENTRY_ID}&dato=2026-11-27`,
    );
    expect(await screen.findByLabelText(da.search.count)).toBeTruthy();
    expect(calls.some((c) => c.path.startsWith('/api/diary'))).toBe(true);
  });
});

describe('goals', () => {
  it('has "Færdig" above the number pad on both fields', async () => {
    await render({ 'GET /api/profile': { profile: null } }, { goals: GoalsScreen }, '/goals');
    const kcal = await screen.findByLabelText(da.goals.kcal);
    const protein = screen.getByLabelText(da.goals.protein);
    expect(kcal.props.inputAccessoryViewID).toBeTruthy();
    expect(protein.props.inputAccessoryViewID).toBeTruthy();
  });
});

describe('review footer at large text sizes', () => {
  const result: ParseResult = {
    aiRequestId: '0b9a8c7d-1e2f-4a3b-8c9d-0e1f2a3b4c5d',
    items: [
      {
        aiName: 'rugbrød',
        quantity: { grams: 90, unit: 'skive', unitCount: 2 },
        aiConfidence: 'high',
        match: {
          foodId: RUGBROED_ID,
          name: 'Rugbrød, fuldkorn',
          source: 'fcdb',
          score: 0.9,
          per100g: { kcal: 210, protein: 6, carbs: 38, fat: 2 },
          computed: { kcal: 189, protein: 5.4, carbs: 34.2, fat: 1.8 },
        },
        alternatives: [],
        needsReview: false,
      },
    ],
    skipped: [],
  };

  function Review() {
    return (
      <ReviewView
        header={<Text>header</Text>}
        result={result}
        logSource="text"
        date="2026-11-28"
        meal="lunch"
        onMealChange={() => undefined}
        onRetry={() => undefined}
        onSaved={() => undefined}
      />
    );
  }

  it('puts the meal picker beside "Gem i dagbogen" normally and above it at large sizes', async () => {
    await render({ 'GET /api/profile': { profile: null } }, { review: Review }, '/review');
    expect(await screen.findByTestId('save-row')).toHaveStyle({ flexDirection: 'row' });
  });

  it('stacks them at fontScale ≥ 1.6', async () => {
    mockLarge.on = true;
    await render({ 'GET /api/profile': { profile: null } }, { review: Review }, '/review');
    const row = await screen.findByTestId('save-row');
    expect(row).not.toHaveStyle({ flexDirection: 'row' });
    expect(screen.getByTestId('meal-menu')).toBeTruthy();
    expect(screen.getByRole('button', { name: da.review.save })).toBeTruthy();
  });
});

describe('ui', () => {
  it('ListRow reads label, secondary text and value; Loading is a progress bar', async () => {
    function Rows() {
      return (
        <>
          <ListGroup>
            <ListRow label="Mål" sublabel="Pr. dag" value="2.000 kcal" onPress={() => undefined} />
          </ListGroup>
          <Loading label={da.common.loading} />
        </>
      );
    }
    await render({}, { rows: Rows }, '/rows');
    expect(screen.getByRole('button', { name: 'Mål, Pr. dag, 2.000 kcal' })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: da.common.loading })).toBeTruthy();
  });
});
