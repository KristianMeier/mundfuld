import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { da } from '../../shared/i18n/da';

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  /** F12: a temporary demo user (deleted 24 h after it was created). */
  isDemo?: boolean | null;
  demoExpiresAt?: string | null;
};

type SessionResponse = { user: SessionUser } | null;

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
  private readonly _user = signal<SessionUser | null>(null);
  private loaded: Promise<SessionUser | null> | null = null;

  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => this._user() !== null);
  readonly isDemo = computed(() => this._user()?.isDemo === true);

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

  /** F12: creates a fresh demo user with seeded data; the server sets the session cookie. */
  async startDemo(localDate: string): Promise<void> {
    try {
      await firstValueFrom(this.http.post('/api/demo/start', { localDate }));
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
