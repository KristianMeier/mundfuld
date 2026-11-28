import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import DiaryScreen from '@/app/(tabs)/index';
import { da } from '@/i18n/da';
import { addDays } from '@/lib/dates';
import { localDateString } from '@/lib/format';
import {
  ENTRY_ID,
  type Routes,
  dayWith,
  entry,
  fakeFetch,
  layoutWith,
  rugbroedDetail,
} from '@/test-utils/fake-api';

const t = da.diaryNav;
const today = localDateString();

function routes(extra: Routes = {}): Routes {
  return {
    'GET /api/diary': (c: { path: string }) => {
      const date = new URLSearchParams(c.path.split('?')[1]).get('date') ?? today;
      return dayWith(date, date === today ? [entry] : []);
    },
    'GET /api/profile': {
      profile: {
        kcalTarget: 2000,
        proteinGTarget: 90,
        autoSendTranscript: false,
        betaFeatures: [],
      },
    },
    [`GET /api/foods/${rugbroedDetail.id}`]: rugbroedDetail,
    ...extra,
  };
}

async function renderDiary(r: Routes, extraScreens: Record<string, () => null> = {}) {
  const { fetchImpl, calls } = fakeFetch(r);
  await renderRouter(
    {
      _layout: layoutWith(fetchImpl),
      index: DiaryScreen,
      search: () => null,
      goals: () => null,
      log: () => null,
      ...extraScreens,
    },
    { initialUrl: '/' },
  );
  return calls;
}

describe('diary screen', () => {
  it('shows totals against the target and the entries of today', async () => {
    await renderDiary(routes());
    expect(await screen.findByText('Rugbrød, fuldkorn')).toBeTruthy();
    expect(screen.getByTestId('day-title')).toHaveTextContent(da.diary.today);
    expect(screen.getByTestId('kcal-total')).toHaveTextContent('1.811');
    expect(screen.getByText(da.diary.left)).toBeTruthy();
    expect(screen.getByText('2 skiver · 90 g')).toBeTruthy();
    expect(screen.getByText('5,4 / 90 g')).toBeTruthy();
  });

  it('navigates to the previous day and back to today', async () => {
    const calls = await renderDiary(routes());
    await screen.findByText('Rugbrød, fuldkorn');

    await fireEvent.press(screen.getByRole('button', { name: t.prevDay }));
    await waitFor(() => expect(screen.getByTestId('day-title')).toHaveTextContent(t.yesterday));
    await waitFor(() =>
      expect(calls.some((c) => c.path === `/api/diary?date=${addDays(today, -1)}`)).toBe(true),
    );
    expect(screen.queryByText('Rugbrød, fuldkorn')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: t.backToToday }));
    expect(await screen.findByText('Rugbrød, fuldkorn')).toBeTruthy();
    expect(screen.getByTestId('day-title')).toHaveTextContent(da.diary.today);
  });

  it('edits the amount and meal of an entry with PATCH', async () => {
    const calls = await renderDiary(
      routes({ [`PATCH /api/diary/entries/${ENTRY_ID}`]: { ...entry, meal: 'lunch' } }),
    );
    await fireEvent.press(
      await screen.findByRole('button', { name: t.editLabel(entry.foodName, '2 skiver · 90 g') }),
    );
    const count = await screen.findByLabelText(da.search.count);
    expect(count.props.value).toBe('2');
    await fireEvent.press(screen.getByRole('button', { name: da.search.more }));
    await fireEvent.press(screen.getByRole('radio', { name: da.diary.meals.lunch }));
    await fireEvent.press(screen.getByRole('button', { name: t.edit.save }));

    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toBeTruthy());
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      grams: 112.5,
      unit: 'skive',
      unitCount: 2.5,
      meal: 'lunch',
    });
    expect(await screen.findByText(t.edit.saved)).toBeTruthy();
  });

  it('deletes an entry with DELETE', async () => {
    const calls = await renderDiary(routes({ [`DELETE /api/diary/entries/${ENTRY_ID}`]: 204 }));
    await fireEvent.press(
      await screen.findByRole('button', { name: t.editLabel(entry.foodName, '2 skiver · 90 g') }),
    );
    await screen.findByLabelText(da.search.count);
    await fireEvent.press(screen.getByRole('button', { name: t.edit.delete }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'DELETE' && c.path.endsWith(ENTRY_ID))).toBe(true),
    );
    expect(await screen.findByText(t.edit.deleted)).toBeTruthy();
  });

  it('copies an empty meal from yesterday', async () => {
    const calls = await renderDiary(routes({ 'POST /api/diary/copy': { entries: [entry] } }));
    await screen.findByText('Rugbrød, fuldkorn');
    // Breakfast has an entry; lunch is the first empty meal.
    await fireEvent.press(screen.getAllByRole('button', { name: t.copyFromYesterday })[0]!);
    await waitFor(() => expect(calls.find((c) => c.path === '/api/diary/copy')).toBeTruthy());
    expect(calls.find((c) => c.path === '/api/diary/copy')?.body).toEqual({
      fromDate: addDays(today, -1),
      toDate: today,
      meal: 'lunch',
    });
    expect(await screen.findByText(t.copied)).toBeTruthy();
  });

  it('says so when there was nothing to copy', async () => {
    await renderDiary(routes({ 'POST /api/diary/copy': { entries: [] } }));
    await screen.findByText('Rugbrød, fuldkorn');
    await fireEvent.press(screen.getAllByRole('button', { name: t.copyFromYesterday })[0]!);
    expect(await screen.findByText(t.nothingToCopy)).toBeTruthy();
  });

  it('saves a meal as a saved meal', async () => {
    const calls = await renderDiary(
      routes({
        'POST /api/saved-meals': {
          id: '9c4f4061-bfad-4d76-a0b1-3b4c5d6e7f80',
          name: 'Min morgenmad',
          createdAt: '2026-11-27T08:00:00.000Z',
          items: [],
          totals: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
        },
      }),
    );
    await fireEvent.press(
      await screen.findByRole('button', {
        name: da.savedMeals.saveAsLabel(da.diary.meals.breakfast),
      }),
    );
    await fireEvent.press(screen.getByRole('button', { name: da.savedMeals.save }));
    expect(await screen.findByText(da.savedMeals.nameRequired)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(da.savedMeals.nameLabel), ' Min morgenmad ');
    await fireEvent.press(screen.getByRole('button', { name: da.savedMeals.save }));
    await waitFor(() => expect(calls.find((c) => c.path === '/api/saved-meals')).toBeTruthy());
    expect(calls.find((c) => c.path === '/api/saved-meals')?.body).toEqual({
      name: 'Min morgenmad',
      date: today,
      meal: 'breakfast',
    });
    expect(await screen.findByText(da.savedMeals.saved('Min morgenmad'))).toBeTruthy();
  });

  it('opens the goals screen once for a user without a profile (onboarding)', async () => {
    await renderDiary(routes({ 'GET /api/profile': { profile: null } }), {
      goals: () => null,
    });
    await waitFor(() => expect(screen).toHavePathname('/goals'));
    expect(screen).toHaveSearchParams({ onboarding: '1' });
  });

  it('links to search with the date and meal', async () => {
    await renderDiary(routes());
    await screen.findByText('Rugbrød, fuldkorn');
    await fireEvent.press(screen.getByRole('button', { name: t.addTo(da.diary.meals.dinner) }));
    await waitFor(() => expect(screen).toHavePathname('/search'));
    expect(screen).toHaveSearchParams({ dato: today, maaltid: 'dinner' });
  });

  it('shows the quick actions and the goals button on the plate', async () => {
    await renderDiary(routes());
    await screen.findByText('Rugbrød, fuldkorn');
    expect(screen.getByRole('button', { name: t.goalsLabel })).toBeTruthy();
    expect(screen.getByRole('button', { name: t.barcodeLabel })).toBeTruthy();
    expect(screen.getByRole('button', { name: t.searchLabel })).toBeTruthy();
    expect(
      within(screen.getByRole('button', { name: da.diary.logFood })).getByText(da.diary.logFood),
    ).toBeTruthy();
  });
});
