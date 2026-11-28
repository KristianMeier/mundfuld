import * as QuickActions from 'expo-quick-actions';
import { type RouterAction, useQuickActionRouting } from 'expo-quick-actions/router';
import { useEffect } from 'react';
import { da } from '@/i18n/da';

/**
 * App icon quick actions (DESIGN-APP.md "Native-only features" 2): long-press the icon for
 * "Log med stemme", "Tag billede" and "Scan stregkode". Each item carries an Expo Router href
 * (`params.href`), which `useQuickActionRouting` opens – also on a cold start.
 */
export const QUICK_ACTIONS: RouterAction[] = [
  {
    id: 'log-voice',
    title: da.quickActions.voice,
    icon: 'symbol:mic.fill',
    params: { href: '/log?mode=voice' },
  },
  {
    id: 'log-photo',
    title: da.quickActions.photo,
    icon: 'symbol:camera',
    params: { href: '/log?mode=photo' },
  },
  {
    id: 'barcode',
    title: da.quickActions.barcode,
    icon: 'symbol:barcode.viewfinder',
    params: { href: '/barcode' },
  },
];

/**
 * Removes the quick actions (sign-out, account deletion, an ended demo): a signed-out app icon
 * must not offer "Log med stemme". The tabs register them again on the next sign-in.
 */
export function clearQuickActions(): void {
  QuickActions.setItems([]).catch(() => undefined);
}

/**
 * Registers the quick actions and routes them. Use it in a layout that only exists for a
 * signed-in user (the tabs), never in the root layout (the hook navigates on mount).
 */
export function useQuickActions(): void {
  useQuickActionRouting();
  useEffect(() => {
    QuickActions.setItems(QUICK_ACTIONS).catch(() => undefined);
  }, []);
}
