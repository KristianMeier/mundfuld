import { Slot } from 'expo-router';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import ConsentScreen from '@/app/consent';
import { SocialButtons } from '@/components/social-buttons';
import { da } from '@/i18n/da';
import type { AuthService } from '@/lib/auth';
import { resolveSocialConfig } from '@/lib/config';
import { SessionProvider } from '@/lib/session';
import { type NativeSocial, SocialUnavailableError } from '@/lib/social';

const user = { id: 'u1', name: 'Sofie', email: 'sofie@example.com', needsConsent: false };
const newUser = { ...user, needsConsent: true };

function fakeAuth(signedIn: typeof user | null = null) {
  return {
    getSession: jest.fn(async () => signedIn),
    signIn: jest.fn(async () => user),
    signUp: jest.fn(async () => user),
    startDemo: jest.fn(async () => user),
    signOut: jest.fn(async () => undefined),
    getCookie: jest.fn(async () => 'better-auth.session_token=abc'),
    signInSocial: jest.fn(async () => newUser),
    acceptConsent: jest.fn(async () => user),
  } satisfies AuthService;
}

function layout(auth: AuthService) {
  return function TestLayout() {
    return (
      <SessionProvider auth={auth} baseUrl="https://api.test">
        <Slot />
      </SessionProvider>
    );
  };
}

const configured = resolveSocialConfig({
  googleWebClientId: 'web.apps.googleusercontent.com',
  googleIosClientId: 'ios.apps.googleusercontent.com',
  apple: 'true',
});

function fakeNative(overrides: Partial<NativeSocial> = {}): NativeSocial {
  return {
    google: jest.fn(async () => ({ token: 'google-id-token' })),
    apple: jest.fn(async () => ({
      token: 'apple-id-token',
      user: { name: { firstName: 'Mads' } },
    })),
    ...overrides,
  };
}

async function renderButtons(
  props: Parameters<typeof SocialButtons>[0],
  auth: AuthService = fakeAuth(),
) {
  await renderRouter(
    { _layout: layout(auth), index: () => <SocialButtons {...props} /> },
    { initialUrl: '/' },
  );
}

describe('SocialButtons', () => {
  it('shows nothing when no client ids are set', async () => {
    await renderButtons({ config: resolveSocialConfig({}), platform: 'ios' });
    expect(screen.queryByTestId('social-google')).toBeNull();
    expect(screen.queryByTestId('social-apple')).toBeNull();
    expect(screen.queryByText(da.auth.or)).toBeNull();
  });

  it('shows Apple and Google on iOS', async () => {
    await renderButtons({ config: configured, native: fakeNative(), platform: 'ios' });
    expect(await screen.findByTestId('social-apple')).toBeTruthy();
    expect(screen.getByRole('button', { name: da.auth.google })).toBeTruthy();
  });

  it('shows only Google on Android', async () => {
    await renderButtons({ config: configured, native: fakeNative(), platform: 'android' });
    expect(screen.getByRole('button', { name: da.auth.google })).toBeTruthy();
    expect(screen.queryByTestId('social-apple')).toBeNull();
  });

  it('signs in with the Google ID token', async () => {
    const auth = fakeAuth();
    const native = fakeNative();
    await renderButtons({ config: configured, native, platform: 'android' }, auth);
    await fireEvent.press(screen.getByRole('button', { name: da.auth.google }));
    await waitFor(() =>
      expect(auth.signInSocial).toHaveBeenCalledWith('google', { token: 'google-id-token' }),
    );
    expect(native.google).toHaveBeenCalledWith(configured);
  });

  it('passes Apple’s first-time name along', async () => {
    const auth = fakeAuth();
    await renderButtons({ config: configured, native: fakeNative(), platform: 'ios' }, auth);
    await fireEvent.press(await screen.findByTestId('social-apple'));
    await waitFor(() =>
      expect(auth.signInSocial).toHaveBeenCalledWith('apple', {
        token: 'apple-id-token',
        user: { name: { firstName: 'Mads' } },
      }),
    );
  });

  it('does nothing when the user cancels', async () => {
    const auth = fakeAuth();
    const native = fakeNative({ google: jest.fn(async () => null) });
    await renderButtons({ config: configured, native, platform: 'android' }, auth);
    await fireEvent.press(screen.getByRole('button', { name: da.auth.google }));
    await waitFor(() => expect(native.google).toHaveBeenCalled());
    expect(auth.signInSocial).not.toHaveBeenCalled();
    expect(screen.queryByText(da.auth.errors.socialFailed)).toBeNull();
  });

  it('explains that Google needs a real build in Expo Go', async () => {
    const native = fakeNative({
      google: jest.fn(async () => {
        throw new SocialUnavailableError();
      }),
    });
    await renderButtons({ config: configured, native, platform: 'android' });
    await fireEvent.press(screen.getByRole('button', { name: da.auth.google }));
    expect(await screen.findByText(da.auth.errors.socialUnavailable)).toBeTruthy();
  });

  it('says on sign-up that consent comes next', async () => {
    await renderButtons({ config: configured, consentNote: true, platform: 'android' });
    expect(screen.getByText(da.auth.socialConsentNote)).toBeTruthy();
  });
});

describe('consent screen', () => {
  async function open(auth: AuthService) {
    await renderRouter(
      { _layout: layout(auth), consent: ConsentScreen },
      { initialUrl: '/consent' },
    );
  }

  it('requires both boxes, then saves the consent', async () => {
    const auth = fakeAuth(newUser);
    await open(auth);
    expect(screen.getByText(da.auth.consentTitle)).toBeTruthy();
    expect(screen.getByRole('link', { name: da.auth.privacyLink })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: da.auth.consentButton }));
    expect(await screen.findByText(da.auth.errors.consentRequired)).toBeTruthy();
    await fireEvent.press(screen.getByRole('checkbox', { name: da.auth.consent }));
    await fireEvent.press(screen.getByRole('button', { name: da.auth.consentButton }));
    expect(await screen.findByText(da.auth.errors.adultRequired)).toBeTruthy();
    expect(auth.acceptConsent).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('checkbox', { name: da.auth.adult }));
    await fireEvent.press(screen.getByRole('button', { name: da.auth.consentButton }));
    await waitFor(() => expect(auth.acceptConsent).toHaveBeenCalledTimes(1));
  });

  it('"Log ud" signs out without accepting', async () => {
    const auth = fakeAuth(newUser);
    await open(auth);
    await fireEvent.press(screen.getByRole('button', { name: da.auth.logout }));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalled());
    expect(auth.acceptConsent).not.toHaveBeenCalled();
  });
});
