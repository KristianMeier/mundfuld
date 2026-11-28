import { da } from '@/i18n/da';
import { type AuthErrorLike, authErrorMessage } from './auth-errors';

export type SessionUser = { id: string; name: string; email: string };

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
type UserPayload = { user?: { id: string; name: string; email: string } | null } | null;

/** The subset of the Better Auth client we use (keeps the adapter testable). */
export type BetterAuthLike = {
  getSession(): Promise<BetterAuthResult<UserPayload>>;
  signIn: {
    email(body: { email: string; password: string }): Promise<BetterAuthResult<UserPayload>>;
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
  return u ? { id: u.id, name: u.name, email: u.email } : null;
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

  return {
    async getSession() {
      try {
        const { data } = await client.getSession();
        return toUser(data);
      } catch {
        return null;
      }
    },
    signIn: (email, password) => run(() => client.signIn.email({ email, password })),
    signUp: (input) => run(() => client.signUp.email(input)),
    async startDemo(localDate) {
      let result: Awaited<ReturnType<BetterAuthLike['$fetch']>>;
      try {
        result = await client.$fetch(`${baseUrl}/api/demo/start`, {
          method: 'POST',
          body: { localDate },
        });
      } catch {
        throw new AuthError(da.common.networkError);
      }
      if (result.error) throw new AuthError(demoErrorMessage(result.error));
      const user = await this.getSession();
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
