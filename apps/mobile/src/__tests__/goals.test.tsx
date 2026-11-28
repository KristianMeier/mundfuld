import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import GoalsScreen from '@/app/goals';
import { da } from '@/i18n/da';
import { type Routes, fakeFetch, layoutWith } from '@/test-utils/fake-api';

const profile = {
  kcalTarget: 2200,
  proteinGTarget: null,
  autoSendTranscript: false,
  betaFeatures: [],
};

async function renderGoals(r: Routes, url = '/goals') {
  const { fetchImpl, calls } = fakeFetch(r);
  await renderRouter(
    { _layout: layoutWith(fetchImpl), index: () => null, goals: GoalsScreen },
    { initialUrl: url },
  );
  return calls;
}

describe('goals screen', () => {
  it('prefills the current targets, validates and saves with PUT', async () => {
    const calls = await renderGoals({
      'GET /api/profile': { profile },
      'PUT /api/profile': { profile: { ...profile, kcalTarget: 1800, proteinGTarget: 120 } },
    });
    expect(await screen.findByText(da.goals.editTitle)).toBeTruthy();
    const kcal = screen.getByLabelText(da.goals.kcal);
    await waitFor(() => expect(kcal.props.value).toBe('2200'));

    await fireEvent.changeText(kcal, '1000');
    await fireEvent.changeText(screen.getByLabelText(da.goals.protein), '500');
    await fireEvent.press(screen.getByRole('button', { name: da.goals.save }));
    expect(await screen.findByText(da.goals.errors.kcalLow)).toBeTruthy();
    expect(screen.getByText(da.goals.errors.protein)).toBeTruthy();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);

    await fireEvent.changeText(kcal, '1.800');
    await fireEvent.changeText(screen.getByLabelText(da.goals.protein), '120');
    await fireEvent.press(screen.getByRole('button', { name: da.goals.save }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')).toBeTruthy());
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      kcalTarget: 1800,
      proteinGTarget: 120,
    });
    await waitFor(() => expect(screen).toHavePathname('/'));
  });

  it('onboarding can be skipped, which saves no targets', async () => {
    const calls = await renderGoals(
      {
        'GET /api/profile': { profile: null },
        'PUT /api/profile': {
          profile: {
            kcalTarget: null,
            proteinGTarget: null,
            autoSendTranscript: false,
            betaFeatures: [],
          },
        },
      },
      '/goals?onboarding=1',
    );
    expect(await screen.findByText(da.goals.title)).toBeTruthy();
    expect(screen.getByText(da.goals.intro)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: da.goals.skip }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')).toBeTruthy());
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      kcalTarget: null,
      proteinGTarget: null,
    });
  });

  it('shows the server error', async () => {
    await renderGoals({
      'GET /api/profile': { profile },
      'PUT /api/profile': () => {
        throw new TypeError('offline');
      },
    });
    await fireEvent.press(await screen.findByRole('button', { name: da.goals.save }));
    expect(await screen.findByText(da.common.networkError)).toBeTruthy();
  });
});
