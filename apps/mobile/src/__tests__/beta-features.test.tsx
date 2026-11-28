import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { ActionSheetIOS, Alert, Share } from 'react-native';
import DiaryScreen from '@/app/(tabs)/(diary)/index';
import HistoryScreen from '@/app/(tabs)/history/index';
import HouseholdScreen from '@/app/(tabs)/settings/household';
import ExtraFeaturesScreen from '@/app/(tabs)/settings/features';
import SettingsScreen from '@/app/(tabs)/settings/index';
import HouseholdInvitationScreen from '@/app/husstand';
import RecipeScreen from '@/app/recipe';
import { da } from '@/i18n/da';
import { formatDayDa, localDateString } from '@/lib/format';
import { SearchScreen } from '@/screens/search-screen';
import {
  RUGBROED_ID,
  type Routes,
  SKYR_ID,
  dayWith,
  entry,
  fakeFetch,
  layoutWith,
  skyrSummary,
} from '@/test-utils/fake-api';

const mockOpenBrowser = jest.fn(async (_url: string) => ({ type: 'opened' }));
// The meal "…" menu is a SwiftUI Menu on the phone; here it is the action-sheet button.
jest.mock('@/components/meal-menu', () => {
  const actual = jest.requireActual('@/components/meal-menu');
  return { ...actual, MealMenu: actual.MealMenuFallback };
});
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (url: string) => mockOpenBrowser(url) }));

const today = localDateString();
const TOKEN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123456';
const SHARE_ID = '1a2b3c4d-1111-4222-8333-944455566677';
const ITEM_ID = '2b3c4d5e-2222-4333-8444-a55566677788';
const AI_ID = '3c4d5e6f-3333-4444-8555-b66677788899';

function profile(betaFeatures: string[]) {
  return {
    profile: { kcalTarget: 2000, proteinGTarget: 90, autoSendTranscript: false, betaFeatures },
  };
}

function diaryRoutes(betaFeatures: string[], extra: Routes = {}): Routes {
  return {
    'GET /api/diary': (c: { path: string }) => {
      const date = new URLSearchParams(c.path.split('?')[1]).get('date') ?? today;
      return dayWith(date, date === today ? [entry] : []);
    },
    'GET /api/profile': profile(betaFeatures),
    ...extra,
  };
}

async function render(routes: Routes, screens: Record<string, () => unknown>, initialUrl = '/') {
  const { fetchImpl, calls } = fakeFetch(routes);
  await renderRouter(
    {
      _layout: layoutWith(fetchImpl),
      ...(screens as Record<string, () => null>),
    },
    { initialUrl },
  );
  return calls;
}

const diaryScreens = {
  index: DiaryScreen,
  add: () => null,
  goals: () => null,
  log: () => null,
  barcode: () => null,
  entry: () => null,
};

afterEach(() => {
  jest.restoreAllMocks();
  mockOpenBrowser.mockClear();
});

// --- whatsMissing ---------------------------------------------------------------------------

describe('beta whatsMissing in the diary', () => {
  const suggestions = {
    date: today,
    status: 'suggestions',
    proteinLeft: 84.6,
    kcalLeft: 1811,
    suggestions: [{ food: skyrSummary, grams: 150, kcal: 95, protein: 16.5, favorite: false }],
  };

  it('is not there without the switch', async () => {
    const calls = await render(diaryRoutes([]), diaryScreens);
    await screen.findByText('Rugbrød, fuldkorn');
    await waitFor(() => expect(calls.some((c) => c.path === '/api/profile')).toBe(true));
    expect(screen.queryByTestId('whats-missing')).toBeNull();
    expect(calls.some((c) => c.path.startsWith('/api/suggestions'))).toBe(false);
  });

  it('stays collapsed until asked, then adds a suggestion with "Tilføj"', async () => {
    const calls = await render(
      diaryRoutes(['whatsMissing'], {
        'GET /api/suggestions/protein': suggestions,
        'POST /api/diary/entries': { entries: [] },
      }),
      diaryScreens,
    );
    await screen.findByTestId('whats-missing');
    expect(calls.some((c) => c.path.startsWith('/api/suggestions'))).toBe(false);

    await fireEvent.press(screen.getByRole('button', { name: da.whatsMissing.show }));
    expect(await screen.findByText('Skyr, naturel')).toBeTruthy();
    expect(calls.some((c) => c.path === `/api/suggestions/protein?date=${today}`)).toBe(true);
    expect(screen.getByTestId('whats-missing-text')).toHaveTextContent(
      da.whatsMissing.intro('85', '1.811'),
    );
    expect(screen.getByText('150 g · 95 kcal · 16,5 g protein')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: da.whatsMissing.add('Skyr, naturel') }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path === '/api/diary/entries')).toBe(true),
    );
    const post = calls.find((c) => c.method === 'POST' && c.path === '/api/diary/entries');
    expect(post?.body).toMatchObject({
      date: today,
      items: [{ foodId: SKYR_ID, grams: 150, logSource: 'search' }],
    });
    expect(await screen.findByText(da.whatsMissing.added('Skyr, naturel'))).toBeTruthy();
  });
});

// --- household: diary -----------------------------------------------------------------------

describe('beta household in the diary', () => {
  const suggestion = {
    id: SHARE_ID,
    fromFirstName: 'Bo',
    date: today,
    meal: 'dinner',
    createdAt: `${today}T17:00:00.000Z`,
    expiresAt: '2026-12-01T17:00:00.000Z',
    items: [
      {
        id: ITEM_ID,
        foodId: RUGBROED_ID,
        foodName: 'Rugbrød, fuldkorn',
        source: 'fcdb',
        grams: 90,
        unit: 'skive',
        unitCount: 2,
        per100g: { kcal: 210, protein: 6, carbs: 38, fat: 2 },
      },
    ],
  };

  it('saves my own portion of a shared meal', async () => {
    let accepted = false;
    const calls = await render(
      diaryRoutes(['household'], {
        'GET /api/household/shares': () => ({ suggestions: accepted ? [] : [suggestion] }),
        [`POST /api/household/shares/${SHARE_ID}/accept`]: () => {
          accepted = true;
          return { entries: [] };
        },
      }),
      diaryScreens,
    );
    expect(
      await screen.findByText(
        da.household.suggestionFrom('Bo', da.diary.meals.dinner, formatDayDa(today)),
      ),
    ).toBeTruthy();
    // 1½ portion → 135 g and 3 skiver.
    await fireEvent.press(screen.getByRole('radio', { name: '1½×' }));
    expect(screen.getByLabelText(da.household.gramsLabel('Rugbrød, fuldkorn'))).toHaveDisplayValue(
      '135',
    );
    await fireEvent.press(screen.getByRole('radio', { name: da.diary.meals.lunch }));
    await fireEvent.press(screen.getByRole('button', { name: da.household.save }));
    await waitFor(() =>
      expect(calls.some((c) => c.path === `/api/household/shares/${SHARE_ID}/accept`)).toBe(true),
    );
    const post = calls.find((c) => c.path === `/api/household/shares/${SHARE_ID}/accept`);
    expect(post?.body).toEqual({
      date: today,
      meal: 'lunch',
      items: [{ itemId: ITEM_ID, grams: 135, unit: 'skive', unitCount: 3 }],
    });
    expect(await screen.findByText(da.household.saved)).toBeTruthy();
    expect(screen.queryByTestId('household-suggestion')).toBeNull();
  });

  it('asks for at least one item, and "Nej tak" removes the suggestion', async () => {
    const calls = await render(
      diaryRoutes(['household'], {
        'GET /api/household/shares': { suggestions: [suggestion] },
        [`DELETE /api/household/shares/${SHARE_ID}`]: 204,
      }),
      diaryScreens,
    );
    await fireEvent.press(
      await screen.findByRole('checkbox', { name: da.household.include('Rugbrød, fuldkorn') }),
    );
    await fireEvent.press(screen.getByRole('button', { name: da.household.save }));
    expect(screen.getByText(da.household.nothingSelected)).toBeTruthy();
    expect(calls.some((c) => c.path.endsWith('/accept'))).toBe(false);

    await fireEvent.press(screen.getByRole('button', { name: da.household.dismiss }));
    expect(await screen.findByText(da.household.dismissed)).toBeTruthy();
    expect(calls.some((c) => c.method === 'DELETE' && c.path.endsWith(SHARE_ID))).toBe(true);
  });

  it('shares a meal from its ⋯ menu', async () => {
    jest
      .spyOn(ActionSheetIOS, 'showActionSheetWithOptions')
      .mockImplementationOnce((options, callback) =>
        callback(options.options.indexOf(da.household.shareMeal)),
      );
    const calls = await render(
      diaryRoutes(['household'], {
        'GET /api/household/shares': { suggestions: [] },
        'GET /api/household': {
          household: {
            id: 'h1',
            members: [
              { id: 'u1', firstName: 'Sofie', isMe: true, joinedAt: '2026-11-20T10:00:00.000Z' },
              { id: 'u2', firstName: 'Bo', isMe: false, joinedAt: '2026-11-21T10:00:00.000Z' },
            ],
          },
          invitations: [],
        },
        'POST /api/household/shares': { shared: 1 },
      }),
      diaryScreens,
    );
    await screen.findByText('Rugbrød, fuldkorn');
    await waitFor(() => expect(calls.some((c) => c.path === '/api/profile')).toBe(true));
    await fireEvent.press(
      screen.getByRole('button', { name: da.diaryNav.mealMenu(da.diary.meals.breakfast) }),
    );
    // The only other member is pre-selected.
    expect(await screen.findByRole('checkbox', { name: 'Bo' })).toBeChecked();
    await fireEvent.press(screen.getByRole('button', { name: da.household.shareSend }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path === '/api/household/shares')).toBe(
        true,
      ),
    );
    expect(calls.find((c) => c.path === '/api/household/shares' && c.method === 'POST')?.body).toEqual(
      { date: today, meal: 'breakfast', toUserIds: ['u2'] },
    );
    expect(await screen.findByText(da.household.shared('Bo'))).toBeTruthy();
  });
});

// --- household: settings and invitation -----------------------------------------------------

describe('beta household settings', () => {
  const mine = {
    household: {
      id: 'h1',
      members: [
        { id: 'u1', firstName: 'Sofie', isMe: true, joinedAt: '2026-11-20T10:00:00.000Z' },
        { id: 'u2', firstName: 'Bo', isMe: false, joinedAt: '2026-11-21T10:00:00.000Z' },
      ],
    },
    invitations: [],
  };

  it('shows the new switches and Husstand only with the switch on', async () => {
    await render(
      { 'GET /api/profile': profile(['household']) },
      { index: SettingsScreen, 'settings/features': ExtraFeaturesScreen },
    );
    expect(await screen.findByTestId('household-row')).toBeTruthy();
    await fireEvent.press(await screen.findByRole('button', { name: da.settings.betaRowLabel(1) }));
    for (const f of ['whatsMissing', 'recipes', 'dietGuidelines', 'household'] as const) {
      expect(await screen.findByTestId(`beta-${f}`)).toBeTruthy();
    }
    await waitFor(() => expect(screen.getByTestId('beta-household')).toHaveProp('value', true));
  });

  it('makes an invitation link and sends it with the share sheet', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    const calls = await render(
      {
        'GET /api/household': mine,
        'POST /api/household/invitations': {
          id: 'i1',
          token: TOKEN,
          expiresAt: '2026-12-05T10:00:00.000Z',
        },
      },
      { household: HouseholdScreen },
      '/household',
    );
    expect(await screen.findByText(da.household.me('Sofie'))).toBeTruthy();
    expect(screen.getByText('Bo')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: da.household.invite }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    const url = `https://www.mundfuld.app/husstand#${TOKEN}`;
    expect(share).toHaveBeenCalledWith({ message: `${da.household.shareText} ${url}`, url });
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
    expect(screen.getByText(url)).toBeTruthy();
  });

  it('asks before leaving the household', async () => {
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    const calls = await render(
      { 'GET /api/household': mine, 'DELETE /api/household/membership': 204 },
      { household: HouseholdScreen },
      '/household',
    );
    await fireEvent.press(await screen.findByRole('button', { name: da.household.leave }));
    expect(alert).toHaveBeenCalledWith(da.household.leave, da.household.leaveConfirm, expect.any(Array));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'DELETE' && c.path === '/api/household/membership')).toBe(
        true,
      ),
    );
    expect(await screen.findByText(da.household.left)).toBeTruthy();
  });

  it('opens a pasted web link as an invitation and joins only on "Ja, deltag"', async () => {
    const calls = await render(
      {
        'GET /api/household': { household: null, invitations: [] },
        'POST /api/household/invitations/preview': {
          inviterFirstName: 'Bo',
          memberCount: 1,
          expiresAt: '2026-12-05T10:00:00.000Z',
        },
        'POST /api/household/invitations/accept': mine,
      },
      { household: HouseholdScreen, husstand: HouseholdInvitationScreen, index: () => null },
      '/household',
    );
    await fireEvent.changeText(
      await screen.findByLabelText(da.household.pasteLabel),
      `https://www.mundfuld.app/husstand#${TOKEN}`,
    );
    await fireEvent.press(screen.getByRole('button', { name: da.household.pasteOpen }));
    expect(await screen.findByText(da.household.joinText('Bo', 1))).toBeTruthy();
    const preview = calls.find((c) => c.path === '/api/household/invitations/preview');
    expect(preview?.body).toEqual({ token: TOKEN });
    expect(calls.some((c) => c.path.endsWith('/accept'))).toBe(false);
    // The token never travels in a URL.
    expect(calls.every((c) => !c.url.includes(TOKEN))).toBe(true);

    await fireEvent.press(screen.getByRole('button', { name: da.household.accept }));
    expect(await screen.findByText(da.household.joined)).toBeTruthy();
    expect(calls.find((c) => c.path.endsWith('/accept'))?.body).toEqual({ token: TOKEN });
  });

  it('opens mundfuld://husstand?t= and says when the link is broken', async () => {
    await render({}, { husstand: HouseholdInvitationScreen }, '/husstand?t=kort');
    expect(await screen.findByText(da.household.noToken)).toBeTruthy();
  });
});

// --- dietGuidelines -------------------------------------------------------------------------

describe('beta dietGuidelines in Historik', () => {
  function historyRoutes(betaFeatures: string[], week: unknown): Routes {
    return {
      'GET /api/profile': profile(betaFeatures),
      'GET /api/history': (c: { path: string }) => {
        const q = new URLSearchParams(c.path.split('?')[1]);
        const from = q.get('from') ?? today;
        const days = Array.from({ length: 7 }, (_, i) => {
          const d = new Date(`${from}T12:00:00Z`);
          d.setUTCDate(d.getUTCDate() + i);
          return {
            date: d.toISOString().slice(0, 10),
            totals: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
            entryCount: 0,
          };
        });
        return { from, to: q.get('to'), days, targets: { kcal: 2000, protein: 90 } };
      },
      'GET /api/diet-guidelines': week,
    };
  }

  const week = {
    from: '2026-11-23',
    to: '2026-11-29',
    loggedDays: 5,
    enough: true,
    guidelines: [
      { key: 'vegetablesFruit', weekGrams: 1500, value: 300, amount: 600, per: 'day' },
      { key: 'fish', weekGrams: 100, value: 140, amount: 350, per: 'week' },
    ],
    vegetablesPerDay: 120,
    excluded: { entries: 2, grams: 300 },
  };

  it('is not there without the switch', async () => {
    const calls = await render(historyRoutes([], week), { index: HistoryScreen });
    await waitFor(() => expect(calls.some((c) => c.path === '/api/profile')).toBe(true));
    expect(screen.queryByTestId('diet-guidelines')).toBeNull();
    expect(calls.some((c) => c.path.startsWith('/api/diet-guidelines'))).toBe(false);
  });

  it('shows neutral bars, wholegrain as text and opens the source in the in-app browser', async () => {
    await render(historyRoutes(['dietGuidelines'], week), { index: HistoryScreen });
    expect(await screen.findByText(da.dietGuidelines.intro(5))).toBeTruthy();
    expect(screen.getAllByTestId('diet-guideline')).toHaveLength(2);
    expect(screen.getByText('300 g pr. dag · kostrådet: 600 g')).toBeTruthy();
    expect(screen.getByText('ca. 140 g pr. uge · kostrådet: 350 g')).toBeTruthy();
    expect(screen.getAllByTestId('diet-bar')[0]).toHaveStyle({ width: '50%' });
    expect(screen.getByTestId('diet-wholegrain')).toHaveTextContent(
      new RegExp(da.dietGuidelines.notComputable),
    );
    expect(screen.getByText(da.dietGuidelines.excluded(2))).toBeTruthy();

    await fireEvent.press(
      screen.getByRole('link', { name: da.dietGuidelines.readMoreLabel('Fisk') }),
    );
    expect(mockOpenBrowser).toHaveBeenCalledWith(
      expect.stringContaining('spis-mindre-koed-vaelg-baelgfrugter-og-fisk'),
    );
  });

  it('says "For få dage" below four logged days', async () => {
    await render(
      historyRoutes(['dietGuidelines'], {
        ...week,
        loggedDays: 2,
        enough: false,
        guidelines: [],
        vegetablesPerDay: null,
      }),
      { index: HistoryScreen },
    );
    expect(await screen.findByText(da.dietGuidelines.tooFewDays)).toBeTruthy();
    expect(screen.getByText(da.dietGuidelines.tooFewDaysHint(2, 4))).toBeTruthy();
    expect(screen.queryByTestId('diet-bar')).toBeNull();
  });
});

// --- recipes --------------------------------------------------------------------------------

describe('beta recipes', () => {
  const candidate = (id: string, name: string, kcal: number, protein: number) => ({
    foodId: id,
    name,
    source: 'fcdb',
    score: 0.9,
    per100g: { kcal, protein, carbs: 0, fat: 10 },
    computed: { kcal, protein, carbs: 0, fat: 10 },
  });
  const parsed = {
    aiRequestId: AI_ID,
    title: 'Lasagne',
    servings: 4,
    servingsStated: false,
    items: [
      {
        aiName: 'hakket oksekød',
        quantity: { grams: 500 },
        aiConfidence: 'high',
        match: candidate(RUGBROED_ID, 'Oksekød, hakket', 200, 20),
        alternatives: [candidate(SKYR_ID, 'Oksekød, hakket, 8-12 % fedt', 180, 20)],
        needsReview: false,
      },
      {
        aiName: 'hemmelig sovs',
        quantity: { grams: 100 },
        aiConfidence: 'low',
        match: null,
        alternatives: [],
        needsReview: true,
      },
    ],
    skipped: [],
    perServing: { kcal: 250, protein: 25, carbs: 0, fat: 12.5 },
  };

  it('shows "Tilføj opskrift" in the Søg tab only with the switch on', async () => {
    const base = {
      'GET /api/favorites': { items: [] },
      'GET /api/foods/recent': { items: [] },
      'GET /api/saved-meals': { meals: [] },
    };
    await render(
      { ...base, 'GET /api/profile': profile(['recipes']) },
      { index: () => <SearchScreen mode="tab" />, recipe: () => null },
    );
    expect(await screen.findByTestId('add-recipe')).toBeTruthy();
  });

  it('parses a pasted recipe, lets the user fix servings and saves one serving', async () => {
    const calls = await render(
      {
        'GET /api/profile': profile(['recipes']),
        'POST /api/recipes/parse': parsed,
        'POST /api/recipes': {
          id: 's1',
          name: 'Lasagne',
          createdAt: '2026-11-28T10:00:00.000Z',
          items: [],
          totals: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
        },
      },
      { recipe: RecipeScreen },
      '/recipe',
    );
    await fireEvent.changeText(
      await screen.findByLabelText(da.recipes.textLabel),
      'Lasagne\n500 g hakket oksekød\nhemmelig sovs',
    );
    await fireEvent.press(screen.getByRole('button', { name: da.recipes.find }));
    expect(await screen.findByText('Oksekød, hakket')).toBeTruthy();
    expect(calls.find((c) => c.path === '/api/recipes/parse')?.body).toEqual({
      text: 'Lasagne\n500 g hakket oksekød\nhemmelig sovs',
    });
    expect(screen.getByText(da.recipes.servingsGuessed)).toBeTruthy();
    expect(screen.getByText(da.recipes.unmatched(1))).toBeTruthy();
    // 500 g × 200 kcal/100 g = 1.000 kcal ÷ 4 = 250 per serving.
    expect(screen.getByTestId('per-serving')).toHaveTextContent(/250 kcal/);

    await fireEvent.press(screen.getByRole('button', { name: da.recipes.fewer }));
    expect(screen.getByTestId('per-serving')).toHaveTextContent(/333 kcal/);

    // An alternative keeps the grams.
    await fireEvent.press(
      screen.getByRole('button', { name: da.aiLog.review.showAlternatives('Oksekød, hakket') }),
    );
    await fireEvent.press(screen.getByText('Oksekød, hakket, 8-12 % fedt'));
    await fireEvent.press(
      screen.getByRole('button', { name: da.review.deleteLabel('hemmelig sovs') }),
    );

    await fireEvent.press(screen.getByRole('button', { name: da.recipes.save }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path === '/api/recipes')).toBe(true),
    );
    expect(calls.find((c) => c.method === 'POST' && c.path === '/api/recipes')?.body).toEqual({
      name: 'Lasagne',
      servings: 3,
      items: [{ foodId: SKYR_ID, grams: 500 }],
    });
    expect(await screen.findByText(da.recipes.saved('Lasagne'))).toBeTruthy();
  });

  it('explains where to switch it on when the beta is off', async () => {
    const calls = await render(
      { 'GET /api/profile': profile([]) },
      { recipe: RecipeScreen },
      '/recipe',
    );
    expect(await screen.findByText(da.recipes.off)).toBeTruthy();
    expect(calls.some((c) => c.path.startsWith('/api/recipes'))).toBe(false);
  });
});
