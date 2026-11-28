import * as QuickActions from 'expo-quick-actions';
import { useQuickActionRouting } from 'expo-quick-actions/router';
import { renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Text } from 'react-native';
import TabsLayout from '@/app/(tabs)/_layout';
import { da } from '@/i18n/da';
import { QUICK_ACTIONS } from '@/lib/quick-actions';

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
