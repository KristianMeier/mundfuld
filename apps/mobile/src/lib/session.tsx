import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { type ApiClient, createApiClient } from './api';
import { offlineQueue } from './offline-queue';
import { placeStore } from './place-store';
import type { SocialProvider } from '@mundfuld/shared';
import type { AuthService, SessionUser, SignUpInput } from './auth';
import type { SocialCredential } from './social';

type SessionState = {
  /** undefined while the stored session is being checked on start-up. */
  user: SessionUser | null | undefined;
  signIn(email: string, password: string): Promise<void>;
  signUp(input: SignUpInput): Promise<void>;
  /** "Fortsæt med Google/Apple" with the ID token from the native sheet. */
  signInSocial(provider: SocialProvider, credential: SocialCredential): Promise<void>;
  /** The consent screen for Google/Apple users (POST /api/me/consent). */
  acceptConsent(): Promise<void>;
  signOut(): Promise<void>;
  /** F12: demo / demo on the login screen – a fresh demo user. */
  startDemo(localDate: string): Promise<void>;
  api: ApiClient;
};

const SessionContext = createContext<SessionState | null>(null);

type Props = {
  auth: AuthService;
  baseUrl: string;
  fetch?: typeof fetch;
  children: ReactNode;
};

/**
 * Holds the signed-in user and an API client that sends the session cookie. A 401 from the
 * API (expired or revoked session) signs the user out locally, which sends them to login.
 */
export function SessionProvider({ auth, baseUrl, fetch: fetchImpl, children }: Props) {
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  const [cookie, setCookie] = useState('');

  const refreshCookie = useCallback(async () => setCookie(await auth.getCookie()), [auth]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const u = await auth.getSession();
      const c = u ? await auth.getCookie() : '';
      if (!alive) return;
      setCookie(c);
      setUser(u);
    })();
    return () => {
      alive = false;
    };
  }, [auth]);

  const signOut = useCallback(async () => {
    // Beta "offline"/"canteen": the queued logs hold health data and the active place is
    // per user – both go on logout and after account deletion (which signs out).
    await offlineQueue()
      .clear()
      .catch(() => undefined);
    placeStore.clear();
    await auth.signOut();
    setCookie('');
    setUser(null);
  }, [auth]);

  const api = useMemo(
    () =>
      createApiClient({
        baseUrl,
        getCookie: () => cookie,
        onUnauthorized: () => void signOut(),
        ...(fetchImpl ? { fetch: fetchImpl } : {}),
      }),
    [baseUrl, cookie, fetchImpl, signOut],
  );

  const value = useMemo<SessionState>(
    () => ({
      user,
      api,
      signOut,
      async signIn(email, password) {
        const u = await auth.signIn(email, password);
        await refreshCookie();
        setUser(u);
      },
      async startDemo(localDate) {
        const u = await auth.startDemo(localDate);
        await refreshCookie();
        setUser(u);
      },
      async signUp(input) {
        const u = await auth.signUp(input);
        await refreshCookie();
        setUser(u);
      },
      async signInSocial(provider, credential) {
        const u = await auth.signInSocial(provider, credential);
        await refreshCookie();
        setUser(u);
      },
      async acceptConsent() {
        setUser(await auth.acceptConsent());
      },
    }),
    [user, api, signOut, auth, refreshCookie],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}
