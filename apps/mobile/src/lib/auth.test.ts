import { da } from '@/i18n/da';
import { type BetterAuthLike, createAuthService } from './auth';
import { authErrorMessage } from './auth-errors';

const user = { id: 'u1', name: 'Sofie', email: 'sofie@example.com' };

function fakeClient(overrides: Partial<BetterAuthLike> = {}): BetterAuthLike {
  return {
    getSession: jest.fn(async () => ({ data: { user }, error: null })),
    signIn: { email: jest.fn(async () => ({ data: { user }, error: null })) },
    signUp: { email: jest.fn(async () => ({ data: { user }, error: null })) },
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
      body: { localDate: '2026-11-28' },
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
