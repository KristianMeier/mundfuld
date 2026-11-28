import * as QuickActions from 'expo-quick-actions';
import { useQuickActionRouting } from 'expo-quick-actions/router';
import { render } from '@testing-library/react-native';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Pressable, Text } from 'react-native';
import TabsLayout from '@/app/(tabs)/_layout';
import { da } from '@/i18n/da';
import { QUICK_ACTIONS } from '@/lib/quick-actions';
import { SessionProvider, useSession } from '@/lib/session';
import { fakeFetch, signedInAuth } from '@/test-utils/fake-api';

describe('app icon quick actions', () => {
  it('offers voice, photo and barcode with SF Symbols and router hrefs', () => {
    expect(QUICK_ACTIONS.map((a) => [a.title, a.icon, a.params.href])).toEqual([
      [da.quickActions.voice, 'symbol:mic.fill', '/log?mode=voice'],
      [da.quickActions.photo, 'symbol:camera', '/log?mode=photo'],
      [da.quickActions.barcode, 'symbol:barcode.viewfinder', '/barcode'],
    ]);
  });

  it('are registered and routed by the signed-in tabs layout', async () => {
    await renderRouter(
      {
        '(tabs)/_layout': TabsLayout,
        '(tabs)/(diary)/index': () => <Text>diary</Text>,
        '(tabs)/history/index': () => null,
        '(tabs)/search/index': () => null,
        '(tabs)/settings/index': () => null,
      },
      { initialUrl: '/' },
    );
    expect(await screen.findByText('diary', { includeHiddenElements: true })).toBeTruthy();
    await waitFor(() => expect(QuickActions.setItems).toHaveBeenCalledWith(QUICK_ACTIONS));
    expect(useQuickActionRouting).toHaveBeenCalled();
  });
});

describe('quick actions and the session', () => {
  it('are cleared on sign-out', async () => {
    const auth = signedInAuth();
    const { fetchImpl } = fakeFetch({});
    function Probe() {
      const { user, signOut } = useSession();
      return (
        <Pressable accessibilityRole="button" onPress={() => void signOut()}>
          <Text>{user ? 'in' : 'out'}</Text>
        </Pressable>
      );
    }
    await render(
      <SessionProvider auth={auth} baseUrl="https://api.test" fetch={fetchImpl}>
        <Probe />
      </SessionProvider>,
    );
    await screen.findByText('in');
    (QuickActions.setItems as jest.Mock).mockClear();
    await act(async () => fireEvent.press(screen.getByRole('button')));
    await screen.findByText('out');
    expect(QuickActions.setItems).toHaveBeenCalledWith([]);
  });
});
