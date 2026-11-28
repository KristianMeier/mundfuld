import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { AccessibilityInfo, Alert as RNAlert } from 'react-native';
import { FoodDetailScreen } from '@/screens/food-screen';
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

// Dynamic Type: tests switch the accessibility text sizes on with mockLarge.on.
const mockLarge = { on: false };
jest.mock('@/lib/use-large-text', () => ({ useLargeText: () => mockLarge.on }));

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
      'add/food': () => <FoodDetailScreen mode="add" />,
      pick: () => <SearchScreen mode="pick" />,
      'pick/food': () => <FoodDetailScreen mode="pick" />,
      'search/index': () => <SearchScreen mode="tab" />,
      'search/food': () => <FoodDetailScreen mode="tab" />,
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

afterEach(() => {
  cancelPick();
  mockLarge.on = false;
  jest.restoreAllMocks();
});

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

  it('opens a food as a pushed screen with the name at once', async () => {
    await renderSearch(routes());
    await fireEvent.changeText(await screen.findByTestId('search-input'), 'rugbrød');
    await fireEvent.press(await screen.findByRole('button', { name: /^Rugbrød, fuldkorn/ }));
    await waitFor(() => expect(screen).toHavePathname('/add/food'));
    expect(screen).toHaveSearchParams({
      id: RUGBROED_ID,
      navn: 'Rugbrød, fuldkorn',
      dato: '2026-11-26',
      maaltid: 'lunch',
      fav: '0',
    });
    expect(screen.getByText('Rugbrød, fuldkorn')).toBeTruthy();
    await screen.findByLabelText(da.search.count);
  });

  it('on the Søg tab, saving pops back to the list and says where it went', async () => {
    const calls = await renderSearch(routes(), '/search');
    await searchAndOpen();
    await fireEvent.press(screen.getByRole('button', { name: t.save }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')).toBeTruthy());
    await waitFor(() => expect(screen).toHavePathname('/search'));
    const meal = (calls.find((c) => c.method === 'POST')?.body as { meal: 'lunch' }).meal;
    expect(await screen.findByTestId('notice')).toHaveTextContent(t.savedIn(da.diary.meals[meal]));
  });

  it('announces the number of results', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await renderSearch(routes());
    await fireEvent.changeText(await screen.findByTestId('search-input'), 'rugbrød');
    await screen.findByRole('button', { name: /^Rugbrød, fuldkorn/ });
    await waitFor(() => expect(announce).toHaveBeenCalledWith(t.results(1)));
  });

  it('stacks the result rows at the large accessibility text sizes', async () => {
    mockLarge.on = true;
    await renderSearch(routes());
    await fireEvent.changeText(await screen.findByTestId('search-input'), 'rugbrød');
    const row = await screen.findByRole('button', { name: /^Rugbrød, fuldkorn/ });
    expect(row).toHaveStyle({ flexDirection: 'column' });
  });

  it('picks the meal for saved meals in the section header', async () => {
    const calls = await renderSearch(
      routes({ [`POST /api/saved-meals/${SAVED_MEAL_ID}/log`]: { entries: [] } }),
    );
    await screen.findByText('Min morgenmad');
    await fireEvent.press(screen.getByRole('radio', { name: da.diary.meals.dinner }));
    await fireEvent.press(
      screen.getByRole('button', {
        name: da.savedMeals.logLabel('Min morgenmad', da.diary.meals.dinner),
      }),
    );
    await waitFor(() =>
      expect(
        calls.find((c) => c.path === `/api/saved-meals/${SAVED_MEAL_ID}/log`)?.body,
      ).toMatchObject({ meal: 'dinner' }),
    );
  });

  it('deletes a saved meal only after the confirm (swipe / VoiceOver action)', async () => {
    const alert = jest.spyOn(RNAlert, 'alert').mockImplementation(() => undefined);
    const calls = await renderSearch(routes({ [`DELETE /api/saved-meals/${SAVED_MEAL_ID}`]: 204 }));
    // No one-tap delete button next to "Log".
    await screen.findByText('Min morgenmad');
    expect(
      screen.queryByRole('button', { name: da.savedMeals.deleteLabel('Min morgenmad') }),
    ).toBeNull();
    await fireEvent(screen.getByTestId(`saved-meal-${SAVED_MEAL_ID}`), 'accessibilityAction', {
      nativeEvent: { actionName: 'delete' },
    });
    expect(alert).toHaveBeenCalledWith(
      da.savedMeals.deleteConfirm('Min morgenmad'),
      da.savedMeals.deleteConfirmText,
      expect.any(Array),
    );
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    const buttons = (alert.mock.calls[0]?.[2] ?? []) as { text?: string; onPress?: () => void }[];
    expect(buttons.map((b) => b.text)).toEqual([da.common.cancel, da.savedMeals.delete]);
    await act(async () => {
      buttons[1]?.onPress?.();
    });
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
