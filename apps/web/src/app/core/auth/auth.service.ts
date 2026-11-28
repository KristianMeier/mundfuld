import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { InjectionToken, Injectable, computed, inject, signal } from '@angular/core';
import { type AuthProviders, type SocialProvider, needsConsent } from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';
import { da } from '../../shared/i18n/da';

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  /** F12: a temporary demo user (deleted 24 h after it was created). */
  isDemo?: boolean | null;
  demoExpiresAt?: string | null;
  /** Null for a Google/Apple user who has not accepted the consent screen yet. */
  healthDataConsentAt?: string | null;
  adultConfirmedAt?: string | null;
};

type SessionResponse = { user: SessionUser } | null;

/** Leaves the app for the Google/Apple login page (a seam so specs never navigate away). */
export const BROWSER_REDIRECT = new InjectionToken<(url: string) => void>('BROWSER_REDIRECT', {
  providedIn: 'root',
  factory: () => (url: string) => window.location.assign(url),
});

const NO_PROVIDERS: AuthProviders = { google: false, apple: false };

export type SignUpInput = {
  name: string;
  email: string;
  password: string;
  healthDataConsent: boolean;
  isAdult: boolean;
};

/**
 * Talks to Better Auth's REST endpoints under /api/auth (same origin, httpOnly cookie).
 * Kept as plain HTTP so the auth library is not shipped to the browser.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly redirect = inject(BROWSER_REDIRECT);
  private readonly _user = signal<SessionUser | null>(null);
  private loaded: Promise<SessionUser | null> | null = null;
  private providersLoaded: Promise<AuthProviders> | null = null;

  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => this._user() !== null);
  readonly isDemo = computed(() => this._user()?.isDemo === true);

  /** Which "Fortsæt med …" buttons to show: only providers the server has keys for. */
  providers(): Promise<AuthProviders> {
    this.providersLoaded ??= firstValueFrom(
      this.http.get<AuthProviders>('/api/auth-providers'),
    ).then(
      (p) => ({ google: p?.google === true, apple: p?.apple === true }),
      () => NO_PROVIDERS,
    );
    return this.providersLoaded;
  }

  /**
   * Starts Better Auth's redirect flow: the server answers with the provider's login URL and
   * the browser goes there. Back on /api/auth/callback/<provider> the server sets the session
   * cookie and sends the user to "/" (errors to /login?error=…).
   */
  async signInSocial(provider: SocialProvider): Promise<void> {
    let res: { url?: string };
    try {
      res = await firstValueFrom(
        this.http.post<{ url?: string }>('/api/auth/sign-in/social', {
          provider,
          callbackURL: '/',
          errorCallbackURL: '/login',
          disableRedirect: true,
        }),
      );
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 0) {
        throw new Error(da.common.networkError, { cause: err });
      }
      throw new Error(da.auth.errors.socialFailed, { cause: err });
    }
    if (!res?.url) throw new Error(da.auth.errors.socialFailed);
    this.redirect(res.url);
  }

  /** POST /api/me/consent for a Google/Apple user, then reloads the session. */
  async acceptConsent(): Promise<void> {
    try {
      await firstValueFrom(
        this.http.post('/api/me/consent', { healthDataConsent: true, isAdult: true }),
      );
    } catch (err) {
      throw new Error(
        err instanceof HttpErrorResponse && err.status === 0
          ? da.common.networkError
          : da.common.genericError,
        { cause: err },
      );
    }
    this.loaded = this.refresh();
    await this.loaded;
  }

  /** Loads the session once per page load (guards call this). */
  ensureLoaded(): Promise<SessionUser | null> {
    this.loaded ??= this.refresh();
    return this.loaded;
  }

  async refresh(): Promise<SessionUser | null> {
    try {
      const res = await firstValueFrom(this.http.get<SessionResponse>('/api/auth/get-session'));
      this._user.set(res?.user ?? null);
    } catch {
      this._user.set(null);
    }
    return this._user();
  }

  async signUp(input: SignUpInput): Promise<void> {
    await this.call('/api/auth/sign-up/email', input);
    this.loaded = this.refresh();
    await this.loaded;
  }

  async signIn(email: string, password: string): Promise<void> {
    await this.call('/api/auth/sign-in/email', { email, password });
    this.loaded = this.refresh();
    await this.loaded;
  }

  /**
   * F12: creates a fresh demo user with seeded data; the server sets the session cookie. Only
   * called after da.auth.demoConsent was shown (demo button or the demo/demo confirm step).
   */
  async startDemo(localDate: string): Promise<void> {
    try {
      await firstValueFrom(this.http.post('/api/demo/start', { localDate, consent: true }));
    } catch (err) {
      throw new Error(demoErrorMessage(err), { cause: err });
    }
    this.loaded = this.refresh();
    await this.loaded;
  }

  async signOut(): Promise<void> {
    try {
      await this.call('/api/auth/sign-out', {});
    } finally {
      this._user.set(null);
      this.loaded = Promise.resolve(null);
    }
  }

  /** Forgets the session locally (the server already ended it, e.g. after account deletion). */
  forgetSession(): void {
    this._user.set(null);
    this.loaded = Promise.resolve(null);
  }

  private async call(url: string, body: unknown): Promise<void> {
    try {
      await firstValueFrom(this.http.post(url, body));
    } catch (err) {
      throw new Error(authErrorMessage(err), { cause: err });
    }
  }
}

/** A signed-in user who still has to accept the consent screen (created through Google/Apple). */
export function userNeedsConsent(user: SessionUser | null): boolean {
  return !!user && needsConsent(user);
}

/** Danish message for ?error=<code> after a failed Google/Apple redirect (Better Auth codes). */
export function socialErrorMessage(code: string | undefined): string | null {
  if (!code) return null;
  return code === 'account_not_linked'
    ? da.auth.errors.accountNotLinked
    : da.auth.errors.socialFailed;
}

/** Danish message for a failed demo start (rate limits and DEMO_BUSY carry their own text). */
export function demoErrorMessage(err: unknown): string {
  if (!(err instanceof HttpErrorResponse)) return da.common.genericError;
  if (err.status === 0) return da.common.networkError;
  const message = (err.error as { error?: { message?: unknown } } | null)?.error?.message;
  return typeof message === 'string' && message ? message : da.auth.demoFailed;
}

/** Maps Better Auth error responses to Danish messages. */
export function authErrorMessage(err: unknown): string {
  if (!(err instanceof HttpErrorResponse)) return da.common.genericError;
  if (err.status === 0) return da.common.networkError;
  if (err.status === 429) return da.auth.errors.tooMany;
  const body = (err.error ?? {}) as { code?: string; message?: string };
  switch (body.code) {
    case 'CONSENT_REQUIRED':
      return da.auth.errors.consentRequired;
    case 'ADULT_REQUIRED':
      return da.auth.errors.adultRequired;
    case 'USER_ALREADY_EXISTS':
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
      return da.auth.errors.userExists;
    case 'INVALID_EMAIL_OR_PASSWORD':
      return da.auth.errors.invalidLogin;
    case 'PASSWORD_TOO_SHORT':
      return da.auth.errors.passwordShort;
    case 'INVALID_EMAIL':
      return da.auth.errors.email;
    default:
      if (err.status === 401) return da.auth.errors.invalidLogin;
      if (err.status === 422) return da.auth.errors.userExists;
      return da.common.genericError;
  }
}
