import { router } from 'expo-router';
import { Platform } from 'react-native';
import { logParamsForDiary } from './diary-date-store';
import { haptic } from './haptics';

/** The iOS major version ("18.5" → 18); 0 off iOS. */
export function iosMajorVersion(
  os: string = Platform.OS,
  version: unknown = Platform.Version,
): number {
  if (os !== 'ios') return 0;
  const major = Number.parseInt(String(version), 10);
  return Number.isNaN(major) ? 0 : major;
}

/**
 * True when the tab bar has its "Log mad" bottom accessory. `NativeTabs.BottomAccessory` is
 * iOS 26+ only (expo-router's docs: "@platform iOS 26+"; older iOS ignores it), so below 26
 * Historik and Indstillinger put "Log mad" in their navigation bar instead (Søg has its own
 * add actions, I dag its plus).
 */
export function hasLogAccessory(
  os: string = Platform.OS,
  version: unknown = Platform.Version,
): boolean {
  return iosMajorVersion(os, version) >= 26;
}

/** "Log mad" from anywhere in the tabs: the day the diary shows (voice is /log's default). */
export function openLogForDiaryDay(): void {
  haptic.light();
  router.push({ pathname: '/log', params: logParamsForDiary() });
}
