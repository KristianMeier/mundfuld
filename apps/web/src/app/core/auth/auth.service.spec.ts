import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { da } from '../../shared/i18n/da';
import {
  AuthService,
  BROWSER_REDIRECT,
  authErrorMessage,
  socialErrorMessage,
  userNeedsConsent,
} from './auth.service';

const err = (status: number, error: unknown) => new HttpErrorResponse({ status, error });

describe('authErrorMessage', () => {
  it('maps Better Auth codes to Danish messages', () => {
    expect(authErrorMessage(err(422, { code: 'USER_ALREADY_EXISTS' }))).toBe(
      da.auth.errors.userExists,
    );
    expect(authErrorMessage(err(401, { code: 'INVALID_EMAIL_OR_PASSWORD' }))).toBe(
      da.auth.errors.invalidLogin,
    );
    expect(authErrorMessage(err(400, { code: 'CONSENT_REQUIRED' }))).toBe(
      da.auth.errors.consentRequired,
    );
    expect(authErrorMessage(err(429, {}))).toBe(da.auth.errors.tooMany);
    expect(authErrorMessage(err(0, null))).toBe(da.common.networkError);
    expect(authErrorMessage(err(500, {}))).toBe(da.common.genericError);
  });
});

describe('AuthService', () => {
  let service: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('loads the session once', async () => {
    const p = service.ensureLoaded();
    http
      .expectOne('/api/auth/get-session')
      .flush({ user: { id: '1', name: 'S', email: 's@x.dk' } });
    expect(await p).toMatchObject({ email: 's@x.dk' });
    expect(service.isLoggedIn()).toBe(true);
    await service.ensureLoaded();
    http.expectNone('/api/auth/get-session');
  });

  it('treats a null session as logged out', async () => {
    const p = service.ensureLoaded();
    http.expectOne('/api/auth/get-session').flush(null);
    expect(await p).toBeNull();
    expect(service.isLoggedIn()).toBe(false);
  });

  it('throws a Danish message when sign-in fails', async () => {
    const p = service.signIn('a@b.dk', 'forkert');
    http
      .expectOne('/api/auth/sign-in/email')
      .flush({ code: 'INVALID_EMAIL_OR_PASSWORD' }, { status: 401, statusText: 'Unauthorized' });
    await expect(p).rejects.toThrow(da.auth.errors.invalidLogin);
  });
});

describe('AuthService – Google/Apple', () => {
  let service: AuthService;
  let http: HttpTestingController;
  const redirect = vi.fn();

  beforeEach(() => {
    redirect.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: BROWSER_REDIRECT, useValue: redirect },
      ],
    });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('asks the server once which providers are configured', async () => {
    const p = service.providers();
    http.expectOne('/api/auth-providers').flush({ google: true, apple: false });
    expect(await p).toEqual({ google: true, apple: false });
    await service.providers();
    http.expectNone('/api/auth-providers');
  });

  it('hides every button when the providers call fails', async () => {
    const p = service.providers();
    http.expectOne('/api/auth-providers').flush(null, { status: 500, statusText: 'Error' });
    expect(await p).toEqual({ google: false, apple: false });
  });

  it('posts to Better Auth and follows the returned provider URL', async () => {
    const p = service.signInSocial('google');
    const req = http.expectOne('/api/auth/sign-in/social');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      provider: 'google',
      callbackURL: '/',
      errorCallbackURL: '/login',
      disableRedirect: true,
    });
    req.flush({ url: 'https://accounts.google.com/o/oauth2/v2/auth?x=1', redirect: false });
    await p;
    expect(redirect).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?x=1');
  });

  it('throws a Danish message when the flow cannot start', async () => {
    const p = service.signInSocial('apple');
    http
      .expectOne('/api/auth/sign-in/social')
      .flush({ code: 'PROVIDER_NOT_FOUND' }, { status: 404, statusText: 'Not Found' });
    await expect(p).rejects.toThrow(da.auth.errors.socialFailed);
    expect(redirect).not.toHaveBeenCalled();
  });

  it('accepts consent and reloads the session', async () => {
    const p = service.acceptConsent();
    const req = http.expectOne('/api/me/consent');
    expect(req.request.body).toEqual({ healthDataConsent: true, isAdult: true });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await Promise.resolve();
    await Promise.resolve();
    const at = '2026-11-28T10:00:00.000Z';
    http.expectOne('/api/auth/get-session').flush({
      user: { id: '1', name: 'S', email: 's@x.dk', healthDataConsentAt: at, adultConfirmedAt: at },
    });
    await p;
    expect(userNeedsConsent(service.user())).toBe(false);
  });
});

describe('userNeedsConsent and socialErrorMessage', () => {
  it('needs consent only for a signed-in user without both timestamps', () => {
    expect(userNeedsConsent(null)).toBe(false);
    expect(
      userNeedsConsent({ id: '1', name: 'S', email: 's@x.dk', healthDataConsentAt: null }),
    ).toBe(true);
  });

  it('maps Better Auth ?error= codes to Danish', () => {
    expect(socialErrorMessage(undefined)).toBeNull();
    expect(socialErrorMessage('account_not_linked')).toBe(da.auth.errors.accountNotLinked);
    expect(socialErrorMessage('state_mismatch')).toBe(da.auth.errors.socialFailed);
  });
});
