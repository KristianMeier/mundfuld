import * as SecureStore from '@/lib/secure-store';
import {
  createContext,
  createElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { type Palette, dark, light } from './tokens';

/** "System/Lys/Mørk" (SPEC.md 14.1). A device setting, like the web's localStorage theme. */
export type ThemePreference = 'system' | 'light' | 'dark';

/** Where the choice is kept. SecureStore is already in the app; the value is not secret. */
export type ThemeStorage = {
  get(): Promise<string | null>;
  set(value: string): Promise<void>;
};

const STORAGE_KEY = 'mundfuld.theme';

export const secureStoreThemeStorage: ThemeStorage = {
  get: () => SecureStore.getItemAsync(STORAGE_KEY),
  set: (value) => SecureStore.setItemAsync(STORAGE_KEY, value),
};

type ThemeState = { preference: ThemePreference; setPreference(p: ThemePreference): void };

// Without a provider (e.g. in tests) the app simply follows the phone.
const ThemeContext = createContext<ThemeState>({
  preference: 'system',
  setPreference: () => undefined,
});

function isPreference(v: unknown): v is ThemePreference {
  return v === 'system' || v === 'light' || v === 'dark';
}

/** Loads and saves the theme choice; wraps the whole app so every screen follows it. */
export function ThemeProvider({
  children,
  storage = secureStoreThemeStorage,
}: {
  children: ReactNode;
  storage?: ThemeStorage;
}) {
  const [preference, setState] = useState<ThemePreference>('system');

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const v = await storage.get();
        if (alive && isPreference(v)) setState(v);
      } catch {
        // No stored choice → follow the phone.
      }
    })();
    return () => {
      alive = false;
    };
  }, [storage]);

  const setPreference = useCallback(
    (p: ThemePreference) => {
      setState(p);
      // A failed write only means the choice is not remembered after a restart.
      void (async () => {
        try {
          await storage.set(p);
        } catch {
          // ignore – see above
        }
      })();
    },
    [storage],
  );

  // PlatformColor and the native bars follow the app's appearance, so the in-app choice is
  // handed to the OS ("unspecified" = follow the phone). Web keeps its own colours.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    try {
      Appearance.setColorScheme(preference === 'system' ? 'unspecified' : preference);
    } catch {
      // No native appearance module (tests): the colours then simply follow the phone.
    }
  }, [preference]);

  const value = useMemo(() => ({ preference, setPreference }), [preference, setPreference]);
  return createElement(ThemeContext.Provider, { value }, children);
}

export function useThemePreference(): ThemeState {
  return useContext(ThemeContext);
}

/** Colours for the current theme: the in-app choice, or the phone's setting for "System". */
export function useTheme(): { colors: Palette; scheme: 'light' | 'dark' } {
  const system = useColorScheme() === 'dark' ? 'dark' : 'light';
  const { preference } = useContext(ThemeContext);
  const scheme = preference === 'system' ? system : preference;
  return { colors: scheme === 'dark' ? dark : light, scheme };
}
