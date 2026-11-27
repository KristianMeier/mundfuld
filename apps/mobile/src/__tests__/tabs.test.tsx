import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Text } from 'react-native';
import TabsLayout from '@/app/(tabs)/_layout';
import { da } from '@/i18n/da';

function Page({ name }: { name: string }) {
  return <Text>{name}</Text>;
}

async function renderTabs() {
  await renderRouter(
    {
      '(tabs)/_layout': TabsLayout,
      '(tabs)/index': () => <Page name="diary" />,
      '(tabs)/history': () => <Page name="history" />,
      '(tabs)/settings': () => <Page name="settings" />,
      log: () => <Page name="log" />,
    },
    { initialUrl: '/' },
  );
}

describe('tab bar', () => {
  it('keeps the URLs /, /history and /settings and marks the current tab', async () => {
    await renderTabs();
    expect(await screen.findByText('diary')).toBeTruthy();
    expect(screen.getByRole('tab', { name: da.tabs.diary })).toBeSelected();

    await fireEvent.press(screen.getByRole('tab', { name: da.tabs.history }));
    await waitFor(() => expect(screen).toHavePathname('/history'));
    expect(screen.getByRole('tab', { name: da.tabs.history })).toBeSelected();

    await fireEvent.press(screen.getByRole('tab', { name: da.tabs.settings }));
    await waitFor(() => expect(screen).toHavePathname('/settings'));
  });

  it('"Log mad" in the middle is a button that opens /log, not a tab', async () => {
    await renderTabs();
    await screen.findByText('diary');
    expect(screen.queryByRole('tab', { name: da.tabs.log })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: da.tabs.log }));
    await waitFor(() => expect(screen).toHavePathname('/log'));
  });
});
