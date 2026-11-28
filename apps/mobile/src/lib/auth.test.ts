import { da } from '@/i18n/da';
import { type BetterAuthLike, createAuthService } from './auth';
import { authErrorMessage, socialErrorMessage } from './auth-errors';

const AT = '2026-11-28T10:00:00.000Z';
/** As get-session returns it (Better Auth additional fields included). */
const apiUser = {
  id: 'u1',
  name: 'Sofie',
  email: 'sofie@example.com',
  healthDataConsentAt: AT,
  adultConfirmedAt: AT,
};
const user = { id: 'u1', name: 'Sofie', email: 'sofie@example.com', needsConsent: false };

function fakeClient(overrides: Partial<BetterAuthLike> = {}): BetterAuthLike {
  return {
    getSession: jest.fn(async () => ({ data: { user: apiUser }, error: null })),
    signIn: {
      email: jest.fn(async () => ({ data: { user: apiUser }, error: null })),
      social: jest.fn(async () => ({ data: { redirect: false, token: 't' }, error: null })),
    },
    signUp: { email: jest.fn(async () => ({ data: { user: apiUser }, error: null })) },
    signOut: jest.fn(async () => ({})),
    getCookie: jest.fn(async () => 'better-auth.session_token=abc'),
    $fetch: jest.fn(async () => ({ data: { entries: 40 }, error: null })),
    ...overrides,
  };
}

describe('createAuthService', () => {
  it('returns the session user, or null when there is none or the call fails', async () => {
    expect(await createAuthService(fakeClient()).getSession()).toEqual(user);
    const none = fakeClient({ getSession: async () => ({ data: null, error: null }) });
    expect(await createAuthService(none).getSession()).toBeNull();
    const broken = fakeClient({
      getSession: async () => {
        throw new Error('offline');
      },
    });
    expect(await createAuthService(broken).getSession()).toBeNull();
  });

  it('sends consent and 18+ with sign-up', async () => {
    const client = fakeClient();
    const input = {
      name: 'Sofie',
      email: 'sofie@example.com',
      password: 'korrekt-hest-1',
      healthDataConsent: true,
      isAdult: true,
    };
    await expect(createAuthService(client).signUp(input)).resolves.toEqual(user);
    expect(client.signUp.email).toHaveBeenCalledWith(input);
  });

  it('turns Better Auth errors into Danish messages', async () => {
    const client = fakeClient({
      signIn: {
        social: jest.fn(),
        email: async () => ({
          data: null,
          error: { status: 401, code: 'INVALID_EMAIL_OR_PASSWORD' },
        }),
      },
    });
    await expect(createAuthService(client).signIn('a@b.dk', 'forkert')).rejects.toThrow(
      da.auth.errors.invalidLogin,
    );
    const offline = fakeClient({
      signIn: {
        social: jest.fn(),
        email: async () => {
          throw new TypeError('Network request failed');
        },
      },
    });
    await expect(createAuthService(offline).signIn('a@b.dk', 'x')).rejects.toThrow(
      da.common.networkError,
    );
  });

  it('signs out locally even when the server call fails', async () => {
    const client = fakeClient({
      signOut: async () => {
        throw new Error('403');
      },
    });
    await expect(createAuthService(client).signOut()).resolves.toBeUndefined();
  });

  it('starts a demo through the Expo plugin fetch, then reads the new session', async () => {
    const client = fakeClient();
    await expect(
      createAuthService(client, 'https://api.test').startDemo('2026-11-28'),
    ).resolves.toEqual(user);
    expect(client.$fetch).toHaveBeenCalledWith('https://api.test/api/demo/start', {
      method: 'POST',
      body: { localDate: '2026-11-28', consent: true },
    });
    const busy = fakeClient({
      $fetch: async () => ({
        data: null,
        error: { status: 503, error: { message: 'Demoen er meget brugt lige nu.' } },
      }),
    });
    await expect(createAuthService(busy).startDemo('2026-11-28')).rejects.toThrow(
      'Demoen er meget brugt lige nu.',
    );
  });

  it('returns the stored cookie header', async () => {
    await expect(createAuthService(fakeClient()).getCookie()).resolves.toBe(
      'better-auth.session_token=abc',
    );
  });
});

describe('authErrorMessage', () => {
  it.each([
    [{ status: 400, code: 'CONSENT_REQUIRED' }, da.auth.errors.consentRequired],
    [{ status: 400, code: 'ADULT_REQUIRED' }, da.auth.errors.adultRequired],
    [{ status: 422, code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL' }, da.auth.errors.userExists],
    [{ status: 429 }, da.auth.errors.tooMany],
    [{ status: 500 }, da.common.genericError],
  ])('%j gives a Danish message', (err, message) => {
    expect(authErrorMessage(err)).toBe(message);
  });
});

describe('Google/Apple and consent', () => {
  it('signs in with the ID token, then reads the session (with the consent state)', async () => {
    const client = fakeClient({
      getSession: jest.fn(async () => ({
        data: { user: { ...apiUser, healthDataConsentAt: null, adultConfirmedAt: null } },
        error: null,
      })),
    });
    const credential = { token: 'id-token', user: { name: { firstName: 'Mads' } } };
    await expect(createAuthService(client).signInSocial('apple', credential)).resolves.toEqual({
      ...user,
      needsConsent: true,
    });
    expect(client.signIn.social).toHaveBeenCalledWith({
      provider: 'apple',
      idToken: { token: 'id-token', user: { name: { firstName: 'Mads' } } },
    });
  });

  it('sends only the token when the provider gave no name', async () => {
    const client = fakeClient();
    await createAuthService(client).signInSocial('google', { token: 'g' });
    expect(client.signIn.social).toHaveBeenCalledWith({
      provider: 'google',
      idToken: { token: 'g' },
    });
  });

  it('turns a refused link into a Danish message', async () => {
    const client = fakeClient({
      signIn: {
        email: jest.fn(),
        social: async () => ({
          data: null,
          error: { status: 401, code: 'OAUTH_LINK_ERROR', message: 'account not linked' },
        }),
      },
    });
    await expect(createAuthService(client).signInSocial('google', { token: 'g' })).rejects.toThrow(
      da.auth.errors.accountNotLinked,
    );
  });

  it('accepts consent through the Expo plugin fetch and returns the fresh session', async () => {
    const client = fakeClient({ $fetch: jest.fn(async () => ({ data: null, error: null })) });
    await expect(createAuthService(client, 'https://api.test').acceptConsent()).resolves.toEqual(
      user,
    );
    expect(client.$fetch).toHaveBeenCalledWith('https://api.test/api/me/consent', {
      method: 'POST',
      body: { healthDataConsent: true, isAdult: true },
    });
    const failing = fakeClient({
      $fetch: jest.fn(async () => ({ data: null, error: { status: 500 } })),
    });
    await expect(createAuthService(failing).acceptConsent()).rejects.toThrow(
      da.common.genericError,
    );
  });
});

describe('socialErrorMessage', () => {
  it.each([
    [{ status: 401, message: 'account not linked' }, da.auth.errors.accountNotLinked],
    [{ status: 401, code: 'INVALID_TOKEN' }, da.auth.errors.socialFailed],
    [{ status: 403, code: 'DEMO_NOT_LINKABLE' }, da.auth.errors.socialFailed],
    [{ status: 0 }, da.common.networkError],
  ])('%j gives a Danish message', (err, message) => {
    expect(socialErrorMessage(err)).toBe(message);
  });
});
