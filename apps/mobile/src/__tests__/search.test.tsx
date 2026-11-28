import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { SearchScreen } from '@/screens/search-screen';
import { da } from '@/i18n/da';
import { cancelPick, isPicking, startPick } from '@/lib/pick-store';
import {
  RUGBROED_ID,
  SAVED_MEAL_ID,
  type Routes,
  fakeFetch,
  layoutWith,
  rugbroedDetail,
  rugbroedSummary,
  skyrSummary,
} from '@/test-utils/fake-api';

const t = da.search;

const savedMeal = {
  id: SAVED_MEAL_ID,
  name: 'Min morgenmad',
  createdAt: '2026-11-27T08:00:00.000Z',
  items: [
    {
      foodId: RUGBROED_ID,
      foodName: 'Rugbrød, fuldkorn',
      source: 'fcdb',
      grams: 90,
      unit: 'skive',
      unitCount: 2,
    },
  ],
  totals: { kcal: 189, protein: 5.4, carbs: 34.2, fat: 1.8 },
};

function routes(extra: Routes = {}): Routes {
  return {
    'GET /api/favorites': { items: [] },
    'GET /api/foods/recent': { items: [skyrSummary] },
    'GET /api/saved-meals': { meals: [savedMeal] },
    'GET /api/foods/search': { items: [rugbroedSummary] },
    [`GET /api/foods/${RUGBROED_ID}`]: rugbroedDetail,
    'POST /api/diary/entries': { entries: [] },
    ...extra,
  };
}

async function renderSearch(r: Routes, url = '/add?dato=2026-11-26&maaltid=lunch') {
  const { fetchImpl, calls } = fakeFetch(r);
  await renderRouter(
    {
      _layout: layoutWith(fetchImpl),
      index: () => null,
      add: () => <SearchScreen mode="add" />,
      pick: () => <SearchScreen mode="pick" />,
      'search/index': () => <SearchScreen mode="tab" />,
    },
    { initialUrl: url },
  );
  return calls;
}

async function searchAndOpen() {
  await fireEvent.changeText(await screen.findByTestId('search-input'), 'rugbrød');
  await fireEvent.press(await screen.findByRole('button', { name: /^Rugbrød, fuldkorn/ }));
  await screen.findByLabelText(da.search.count);
}

afterEach(() => cancelPick());

describe('search screen', () => {
  it('shows saved meals, recent foods and the empty-favourites hint', async () => {
    await renderSearch(routes());
    expect(await screen.findByText('Min morgenmad')).toBeTruthy();
    expect(screen.getByText('Skyr, naturel')).toBeTruthy();
    expect(screen.getByText(t.noFavorites)).toBeTruthy();
  });

  it('narrows the empty-query view with "Alt · Favoritter · Gemte måltider"', async () => {
    await renderSearch(routes({ 'GET /api/favorites': { items: [rugbroedSummary] } }));
    expect(await screen.findByText('Min morgenmad')).toBeTruthy();
    expect(screen.getByText('Skyr, naturel')).toBeTruthy();
    expect(screen.getByText('Rugbrød, fuldkorn')).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: t.scopeFavorites }));
    expect(screen.getByText('Rugbrød, fuldkorn')).toBeTruthy();
    expect(screen.queryByText('Min morgenmad')).toBeNull();
    expect(screen.queryByText('Skyr, naturel')).toBeNull();

    await fireEvent.press(screen.getByRole('radio', { name: t.scopeSaved }));
    expect(screen.getByText('Min morgenmad')).toBeTruthy();
    expect(screen.queryByText('Rugbrød, fuldkorn')).toBeNull();
    expect(screen.queryByText('Skyr, naturel')).toBeNull();

    await fireEvent.press(screen.getByRole('radio', { name: t.scopeAll }));
    expect(screen.getByText('Skyr, naturel')).toBeTruthy();
  });

  it('searches after a pause, then saves the chosen amount with logSource search', async () => {
    const calls = await renderSearch(routes());
    await searchAndOpen();
    const searches = calls.filter((c) => c.path.startsWith('/api/foods/search?'));
    expect(searches.map((c) => c.path)).toEqual(['/api/foods/search?q=rugbr%C3%B8d']);

    // Starts at 1 slice (the food's first household unit); preview is display only.
    expect(screen.getByTestId('amount-preview')).toHaveTextContent(
      '≈ 45 g · 95 kcal · 2,7 g protein',
    );
    await fireEvent.press(screen.getByRole('button', { name: da.search.more }));
    await fireEvent.press(screen.getByRole('button', { name: t.save }));

    await waitFor(() => expect(calls.find((c) => c.method === 'POST')).toBeTruthy());
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      date: '2026-11-26',
      meal: 'lunch',
      items: [
        { foodId: RUGBROED_ID, grams: 67.5, unit: 'skive', unitCount: 1.5, logSource: 'search' },
      ],
    });
    await waitFor(() => expect(screen).toHavePathname('/'));
  });

  it('can save in grams and in another meal', async () => {
    const calls = await renderSearch(routes());
    await searchAndOpen();
    await fireEvent.press(screen.getByRole('radio', { name: 'gram' }));
    await fireEvent.changeText(screen.getByLabelText(da.search.count), '120');
    await fireEvent.press(screen.getByRole('radio', { name: da.diary.meals.snack }));
    await fireEvent.press(screen.getByRole('button', { name: t.save }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')).toBeTruthy());
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({
      meal: 'snack',
      items: [{ grams: 120, unit: null, unitCount: null }],
    });
  });

  it('toggles a favourite', async () => {
    let favs: unknown[] = [];
    const calls = await renderSearch(
      routes({
        'GET /api/favorites': () => ({ items: favs }),
        'POST /api/favorites': () => {
          favs = [rugbroedSummary];
          return 204;
        },
      }),
    );
    await searchAndOpen();
    await fireEvent.press(screen.getByRole('button', { name: t.addFavorite }));
    expect(await screen.findByRole('button', { name: t.removeFavorite })).toBeTruthy();
    expect(calls.find((c) => c.path === '/api/favorites' && c.method === 'POST')?.body).toEqual({
      foodId: RUGBROED_ID,
    });
  });

  it('searches Open Food Facts only when the button is pressed', async () => {
    const calls = await renderSearch(
      routes({
        'GET /api/foods/search': { items: [] },
        'GET /api/foods/search/off': {
          items: [{ ...skyrSummary, source: 'off', brand: 'Arla', name: 'Skyr vanilje' }],
        },
      }),
    );
    await fireEvent.changeText(await screen.findByTestId('search-input'), 'skyr');
    expect(await screen.findByText(t.noResults)).toBeTruthy();
    expect(calls.some((c) => c.path.includes('/search/off'))).toBe(false);
    await fireEvent.press(screen.getByRole('button', { name: t.offSearch }));
    expect(await screen.findByText('Skyr vanilje')).toBeTruthy();
    expect(screen.getByText('Arla · Open Food Facts')).toBeTruthy();
    expect(screen.getByText(t.offAttribution)).toBeTruthy();
  });

  it('logs a saved meal with one tap and deletes another', async () => {
    const calls = await renderSearch(
      routes({
        [`POST /api/saved-meals/${SAVED_MEAL_ID}/log`]: { entries: [] },
        [`DELETE /api/saved-meals/${SAVED_MEAL_ID}`]: 204,
      }),
    );
    await fireEvent.press(
      await screen.findByRole('button', {
        name: da.savedMeals.deleteLabel('Min morgenmad'),
      }),
    );
    expect(await screen.findByText(da.savedMeals.deleted)).toBeTruthy();
    expect(screen.queryByText('Min morgenmad')).toBeNull();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
  });

  it('logs a saved meal into the chosen meal', async () => {
    const calls = await renderSearch(
      routes({ [`POST /api/saved-meals/${SAVED_MEAL_ID}/log`]: { entries: [] } }),
    );
    await fireEvent.press(
      await screen.findByRole('button', {
        name: da.savedMeals.logLabel('Min morgenmad', da.diary.meals.lunch),
      }),
    );
    await waitFor(() =>
      expect(calls.find((c) => c.path === `/api/saved-meals/${SAVED_MEAL_ID}/log`)?.body).toEqual({
        date: '2026-11-26',
        meal: 'lunch',
      }),
    );
  });

  it('rejects foods with incomplete nutrition', async () => {
    await renderSearch(
      routes({
        'GET /api/foods/search': {
          items: [{ ...rugbroedSummary, per100g: { ...rugbroedSummary.per100g, fat: null } }],
        },
      }),
    );
    await fireEvent.changeText(await screen.findByTestId('search-input'), 'rugbrød');
    expect(await screen.findByText(new RegExp(t.incomplete))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Rugbrød, fuldkorn/ }));
    expect(await screen.findByText(t.incompleteError)).toBeTruthy();
  });

  it('pick mode: "Vælg" hands the food back instead of saving', async () => {
    const onPick = jest.fn();
    startPick(onPick);
    const calls = await renderSearch(routes(), '/pick');
    expect(screen.queryByText(da.savedMeals.title)).toBeNull();
    await searchAndOpen();
    expect(screen.queryByRole('button', { name: t.save })).toBeNull();
    expect(screen.getByText(t.pickHint)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.pick }));
    expect(onPick).toHaveBeenCalledWith({
      food: rugbroedDetail,
      grams: 45,
      unit: 'skive',
      unitCount: 1,
    });
    expect(isPicking()).toBe(false);
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('without a registered handler, pick=1 saves as usual', async () => {
    await renderSearch(routes(), '/pick');
    await searchAndOpen();
    expect(screen.getByRole('button', { name: t.save })).toBeTruthy();
  });
});
