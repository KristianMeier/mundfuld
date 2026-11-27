import * as Native from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * expo-secure-store (Keychain / Android Keystore) on iOS and Android. The web build exists only
 * for design previews (`expo start --web`), where SecureStore has no implementation, so it falls
 * back to localStorage there. The shipped apps never take the web branch.
 */
function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

const web = {
  getItem: (key: string) => storage()?.getItem(key) ?? null,
  setItem: (key: string, value: string) => storage()?.setItem(key, value),
  getItemAsync: async (key: string) => storage()?.getItem(key) ?? null,
  setItemAsync: async (key: string, value: string) => storage()?.setItem(key, value),
  deleteItemAsync: async (key: string) => storage()?.removeItem(key),
};

const isWeb = Platform.OS === 'web';
export const getItem = isWeb ? web.getItem : Native.getItem;
export const setItem = isWeb ? web.setItem : Native.setItem;
export const getItemAsync = isWeb ? web.getItemAsync : Native.getItemAsync;
export const setItemAsync = isWeb ? web.setItemAsync : Native.setItemAsync;
export const deleteItemAsync = isWeb ? web.deleteItemAsync : Native.deleteItemAsync;
