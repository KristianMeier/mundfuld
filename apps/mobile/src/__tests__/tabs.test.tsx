import { router } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Text } from 'react-native';
import TabsLayout from '@/app/(tabs)/_layout';

function Page({ name }: { name: string }) {
  return <Text>{name}</Text>;
}

async function renderTabs(initialUrl = '/') {
  await renderRouter(
    {
      '(tabs)/_layout': TabsLayout,
      '(tabs)/(diary)/index': () => <Page name="diary" />,
      '(tabs)/history/index': () => <Page name="history" />,
      '(tabs)/search/index': () => <Page name="search" />,
      '(tabs)/settings/index': () => <Page name="settings" />,
      log: () => <Page name="log" />,
    },
    { initialUrl },
  );
}

/**
 * The native tab bar itself is UIKit/Material and not drawn by Jest; these tests check the
 * routes behind it: four tabs at /, /history, /search and /settings, and "Log mad" outside
 * the tabs at /log (a sheet in the root stack).
 */
describe('native tabs', () => {
  it('keeps the URLs /, /history, /search and /settings', async () => {
    await renderTabs();
    expect(await screen.findByText('diary', { includeHiddenElements: true })).toBeTruthy();

    for (const path of ['/history', '/search', '/settings'] as const) {
      await act(() => router.navigate(path));
      await waitFor(() => expect(screen).toHavePathname(path));
    }
  });

  it('opens a tab directly from a deep link', async () => {
    await renderTabs('/history');
    await waitFor(() => expect(screen).toHavePathname('/history'));
    expect(await screen.findByText('history', { includeHiddenElements: true })).toBeTruthy();
  });

  it('"Log mad" is not a tab: /log is its own route', async () => {
    await renderTabs();
    await act(() => router.push('/log'));
    await waitFor(() => expect(screen).toHavePathname('/log'));
  });
});
