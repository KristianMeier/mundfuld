import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { da } from '../../shared/i18n/da';
import { AuthService, authErrorMessage } from './auth.service';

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
