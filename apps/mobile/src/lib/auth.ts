import { type SocialProvider, needsConsent } from '@mundfuld/shared';
import { da } from '@/i18n/da';
import { type AuthErrorLike, authErrorMessage, socialErrorMessage } from './auth-errors';
import type { SocialCredential } from './social';

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  /** A Google/Apple user who has not accepted the consent screen yet (SPEC.md section 11). */
  needsConsent: boolean;
  /** F12: a demo user (deleted 24 h after the start), from get-session like the web. */
  isDemo?: boolean;
  /** ISO time the demo ends; null/absent for real accounts. */
  demoExpiresAt?: string | null;
};

export type SignUpInput = {
  name: string;
  email: string;
  password: string;
  healthDataConsent: boolean;
  isAdult: boolean;
};

/** What the screens need from auth – a small seam so tests never touch SecureStore or the network. */
export type AuthService = {
  getSession(): Promise<SessionUser | null>;
  signIn(email: string, password: string): Promise<SessionUser>;
  signUp(input: SignUpInput): Promise<SessionUser>;
  /** "Fortsæt med Google/Apple": the ID token from the native sheet signs in directly. */
  signInSocial(provider: SocialProvider, credential: SocialCredential): Promise<SessionUser>;
  /** POST /api/me/consent for a Google/Apple user, then the fresh session. */
  acceptConsent(): Promise<SessionUser>;
  signOut(): Promise<void>;
  /** F12: a fresh demo user with 14 days of data (login with demo / demo). */
  startDemo(localDate: string): Promise<SessionUser>;
  /** Cookie header for /api calls (empty when signed out). */
  getCookie(): Promise<string>;
};

/** Thrown by sign-in/sign-up with a Danish message. */
export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthError';
  }
}

type BetterAuthResult<T> = { data: T | null; error: AuthErrorLike | null };
type UserPayload = {
  user?: {
    id: string;
    name: string;
    email: string;
    healthDataConsentAt?: string | Date | null;
    adultConfirmedAt?: string | Date | null;
    isDemo?: boolean | null;
    demoExpiresAt?: string | Date | null;
  } | null;
} | null;

/** The subset of the Better Auth client we use (keeps the adapter testable). */
export type BetterAuthLike = {
  getSession(): Promise<BetterAuthResult<UserPayload>>;
  signIn: {
    email(body: { email: string; password: string }): Promise<BetterAuthResult<UserPayload>>;
    social(body: {
      provider: SocialProvider;
      idToken: { token: string; user?: SocialCredential['user'] };
    }): Promise<BetterAuthResult<unknown>>;
  };
  signUp: {
    email(body: SignUpInput): Promise<BetterAuthResult<UserPayload>>;
  };
  signOut(): Promise<unknown>;
  getCookie(): Promise<string> | string;
  /** better-fetch through the Expo plugin, which stores the Set-Cookie of any response. */
  $fetch(
    url: string,
    options: { method: 'POST'; body: unknown },
  ): Promise<{ data: unknown; error: (AuthErrorLike & { error?: { message?: unknown } }) | null }>;
};

function toUser(payload: UserPayload): SessionUser | null {
  const u = payload?.user;
  if (!u) return null;
  const user: SessionUser = { id: u.id, name: u.name, email: u.email, needsConsent: needsConsent(u) };
  if (u.isDemo === true) {
    user.isDemo = true;
    const exp = u.demoExpiresAt ? new Date(u.demoExpiresAt) : null;
    user.demoExpiresAt = exp && !Number.isNaN(exp.getTime()) ? exp.toISOString() : null;
  }
  return user;
}

/** Danish message for a failed demo start: the API's own text (rate limit, DEMO_BUSY) when it has one. */
export function demoErrorMessage(
  err: { status?: number; error?: { message?: unknown } } | null,
): string {
  if (err?.status === 0) return da.common.networkError;
  const message = err?.error?.message;
  return typeof message === 'string' && message ? message : da.auth.demoFailed;
}

/** baseUrl: the site (the demo endpoint is /api/demo/start, outside Better Auth's /api/auth). */
export function createAuthService(client: BetterAuthLike, baseUrl = ''): AuthService {
  async function run(call: () => Promise<BetterAuthResult<UserPayload>>): Promise<SessionUser> {
    let result: BetterAuthResult<UserPayload>;
    try {
      result = await call();
    } catch {
      throw new AuthError(authErrorMessage({ status: 0 }));
    }
    if (result.error) throw new AuthError(authErrorMessage(result.error));
    const user = toUser(result.data);
    if (!user) throw new AuthError(authErrorMessage(null));
    return user;
  }

  async function getSession(): Promise<SessionUser | null> {
    try {
      const { data } = await client.getSession();
      return toUser(data);
    } catch {
      return null;
    }
  }

  async function post(path: string, body: unknown) {
    try {
      return await client.$fetch(`${baseUrl}${path}`, { method: 'POST', body });
    } catch {
      throw new AuthError(da.common.networkError);
    }
  }

  return {
    getSession,
    signIn: (email, password) => run(() => client.signIn.email({ email, password })),
    signUp: (input) => run(() => client.signUp.email(input)),
    async signInSocial(provider, credential) {
      let result: BetterAuthResult<unknown>;
      try {
        result = await client.signIn.social({
          provider,
          idToken: {
            token: credential.token,
            ...(credential.user ? { user: credential.user } : {}),
          },
        });
      } catch {
        throw new AuthError(da.common.networkError);
      }
      if (result.error) throw new AuthError(socialErrorMessage(result.error));
      // The session (with the consent fields) rather than the sign-in response.
      const user = await getSession();
      if (!user) throw new AuthError(da.auth.errors.socialFailed);
      return user;
    },
    async acceptConsent() {
      const result = await post('/api/me/consent', { healthDataConsent: true, isAdult: true });
      if (result.error) {
        throw new AuthError(
          result.error.status === 0 ? da.common.networkError : da.common.genericError,
        );
      }
      const user = await getSession();
      if (!user) throw new AuthError(da.common.genericError);
      return user;
    },
    async startDemo(localDate) {
      const result = await post('/api/demo/start', { localDate, consent: true });
      if (result.error) throw new AuthError(demoErrorMessage(result.error));
      const user = await getSession();
      if (!user) throw new AuthError(da.auth.demoFailed);
      return user;
    },
    async signOut() {
      // The Expo plugin deletes the stored cookie before the request is sent, so the app is
      // signed out locally even when the server call fails (offline, or Expo Go's exp:// origin).
      try {
        await client.signOut();
      } catch {
        // ignore – see above
      }
    },
    async getCookie() {
      return (await client.getCookie()) ?? '';
    },
  };
}
