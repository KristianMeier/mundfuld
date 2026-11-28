import type { ParseResult } from '@mundfuld/shared';
import { Slot } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert as RNAlert } from 'react-native';
import LogScreen from '@/app/log';
import LoginScreen from '@/app/login';
import SignupScreen from '@/app/signup';
import { da } from '@/i18n/da';
import type { AuthService, SignUpInput } from '@/lib/auth';
import { SessionProvider } from '@/lib/session';

const user = { id: 'u1', name: 'Sofie', email: 'sofie@example.com', needsConsent: false };

function fakeAuth(
  signedIn: boolean,
): AuthService & { signUp: jest.Mock; signIn: jest.Mock; startDemo: jest.Mock } {
  return {
    getSession: jest.fn(async () => (signedIn ? user : null)),
    signIn: jest.fn(async () => user),
    signUp: jest.fn(async (_input: SignUpInput) => user),
    startDemo: jest.fn(async (_localDate: string) => user),
    signOut: jest.fn(async () => undefined),
    getCookie: jest.fn(async () => 'better-auth.session_token=abc'),
    signInSocial: jest.fn(async () => user),
    acceptConsent: jest.fn(async () => user),
  };
}

function layout(auth: AuthService, fetchImpl?: typeof fetch) {
  return function TestLayout() {
    return (
      <SessionProvider
        auth={auth}
        baseUrl="https://api.test"
        {...(fetchImpl ? { fetch: fetchImpl } : {})}
      >
        <Slot />
      </SessionProvider>
    );
  };
}

const mockOpenBrowser = jest.fn(async (_url: string) => ({ type: 'opened' }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (url: string) => mockOpenBrowser(url) }));

type AlertButton = { text: string; style?: string; onPress?: () => void };
/** Spies on the native alert and answers it with the button labelled `answer` (if any). */
function answerAlerts(answer?: string) {
  return jest.spyOn(RNAlert, 'alert').mockImplementation((_title, _text, buttons) => {
    if (answer) (buttons as AlertButton[] | undefined)?.find((b) => b.text === answer)?.onPress?.();
  });
}

afterEach(() => {
  jest.restoreAllMocks();
  mockOpenBrowser.mockClear();
});

describe('sign-up screen', () => {
  it('shows each problem on its own field, not a generic message', async () => {
    const auth = fakeAuth(false);
    await renderRouter(
      { _layout: layout(auth), signup: SignupScreen, login: () => null },
      { initialUrl: '/signup' },
    );
    await fireEvent.changeText(screen.getByLabelText(da.auth.email), 'ikke-en-mail');
    await fireEvent.changeText(screen.getByLabelText(da.auth.password), 'kort');
    await fireEvent.press(screen.getByRole('button', { name: da.auth.signupButton }));
    expect(await screen.findByText(da.auth.errors.nameRequired)).toBeTruthy();
    expect(screen.getByText(da.auth.errors.email)).toBeTruthy();
    expect(screen.getByText(da.auth.errors.passwordShort)).toBeTruthy();
    expect(screen.queryByText(da.auth.errors.required)).toBeNull();
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it('requires consent and 18+ before it calls the server, then sends both', async () => {
    const auth = fakeAuth(false);
    await renderRouter(
      { _layout: layout(auth), signup: SignupScreen, login: () => null },
      { initialUrl: '/signup' },
    );

    await fireEvent.changeText(screen.getByLabelText(da.auth.name), 'Sofie');
    await fireEvent.changeText(screen.getByLabelText(da.auth.email), 'sofie@example.com');
    await fireEvent.changeText(screen.getByLabelText(da.auth.password), 'korrekt-hest-1');
    await fireEvent.press(screen.getByRole('button', { name: da.auth.signupButton }));
    expect(await screen.findByText(da.auth.errors.consentRequired)).toBeTruthy();
    expect(auth.signUp).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('checkbox', { name: da.auth.consent }));
    await fireEvent.press(screen.getByRole('button', { name: da.auth.signupButton }));
    expect(await screen.findByText(da.auth.errors.adultRequired)).toBeTruthy();

    await fireEvent.press(screen.getByRole('checkbox', { name: da.auth.adult }));
    await fireEvent.press(screen.getByRole('button', { name: da.auth.signupButton }));
    await waitFor(() =>
      expect(auth.signUp).toHaveBeenCalledWith({
        name: 'Sofie',
        email: 'sofie@example.com',
        password: 'korrekt-hest-1',
        healthDataConsent: true,
        isAdult: true,
      }),
    );
  });
});

describe('login screen', () => {
  async function openLogin(auth = fakeAuth(false)) {
    await renderRouter(
      { _layout: layout(auth), login: LoginScreen, signup: () => null, index: () => null },
      { initialUrl: '/login' },
    );
    return auth;
  }

  it('opens with three choices; "Log ind" reveals the e-mail form', async () => {
    await openLogin();
    expect(screen.getByRole('button', { name: da.auth.signupButton })).toBeTruthy();
    expect(screen.getByRole('button', { name: da.auth.demoButton })).toBeTruthy();
    expect(screen.queryByLabelText(da.auth.email)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: da.auth.loginWithEmailLabel }));
    expect(screen.getByLabelText(da.auth.email)).toBeTruthy();
    expect(screen.getByLabelText(da.auth.password)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: da.auth.backToChoices }));
    expect(screen.queryByLabelText(da.auth.email)).toBeNull();
  });

  it('"Opret konto" goes to sign-up', async () => {
    await openLogin();
    await fireEvent.press(screen.getByRole('button', { name: da.auth.signupButton }));
    await waitFor(() => expect(screen).toHavePathname('/signup'));
  });

  it('asks with the demo consent text before a demo starts', async () => {
    const alert = answerAlerts(da.common.cancel);
    const auth = await openLogin();
    await fireEvent.press(screen.getByRole('button', { name: da.auth.demoButton }));
    expect(alert).toHaveBeenCalledWith(
      da.auth.demoAlertTitle,
      da.auth.demoConsent,
      expect.any(Array),
    );
    const labels = (alert.mock.calls[0]?.[2] as AlertButton[]).map((b) => b.text);
    expect(labels).toEqual([da.common.cancel, da.auth.privacyLink, da.auth.demoStart]);
    expect(auth.startDemo).not.toHaveBeenCalled();

    // "Læs privatlivspolitikken" opens the policy and does not start the demo.
    alert.mockImplementation((_t, _x, buttons) => {
      (buttons as AlertButton[]).find((b) => b.text === da.auth.privacyLink)?.onPress?.();
    });
    await fireEvent.press(screen.getByRole('button', { name: da.auth.demoButton }));
    expect(mockOpenBrowser).toHaveBeenCalledWith(da.settings.privacyUrl);
    expect(auth.startDemo).not.toHaveBeenCalled();

    alert.mockImplementation((_t, _x, buttons) => {
      (buttons as AlertButton[]).find((b) => b.text === da.auth.demoStart)?.onPress?.();
    });
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: da.auth.demoButton }));
    });
    await waitFor(() =>
      expect(auth.startDemo).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)),
    );
  });

  it('demo / demo starts a fresh demo instead of signing in – after the same question', async () => {
    const alert = answerAlerts(da.auth.demoStart);
    const auth = await openLogin();
    await fireEvent.press(screen.getByRole('button', { name: da.auth.loginWithEmailLabel }));
    await fireEvent.changeText(screen.getByLabelText(da.auth.email), 'demo');
    await fireEvent.changeText(screen.getByLabelText(da.auth.password), 'demo');
    await fireEvent.press(screen.getByRole('button', { name: da.auth.loginButton }));
    await waitFor(() =>
      expect(auth.startDemo).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)),
    );
    expect(auth.signIn).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledTimes(1);
  });
});

describe('log screen ("Skriv")', () => {
  const parse: ParseResult = {
    aiRequestId: '0b9a8c7d-1e2f-4a3b-8c9d-0e1f2a3b4c5d',
    items: [
      {
        aiName: 'rugbrød',
        quantity: { grams: 90, unit: 'skive', unitCount: 2 },
        aiConfidence: 'high',
        match: {
          foodId: '6f1c1f3e-8c7a-4a43-9d8e-0e1f2a3b4c5d',
          name: 'Rugbrød, fuldkorn',
          source: 'fcdb',
          score: 0.9,
          per100g: { kcal: 210, protein: 6, carbs: 38, fat: 2 },
          computed: { kcal: 189, protein: 5.4, carbs: 34.2, fat: 1.8 },
        },
        alternatives: [],
        needsReview: false,
      },
    ],
    skipped: [],
  };

  it('parses the text, shows the review and saves with aiRequestId and logSource text', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      // The beta switches (GET /api/profile) are not part of this flow.
      if (url.endsWith('/api/profile')) {
        return new Response(JSON.stringify({ profile: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      calls.push({ url, init });
      const body = url.endsWith('/api/log/parse') ? parse : { entries: [] };
      return new Response(JSON.stringify(body), {
        status: url.endsWith('/api/log/parse') ? 200 : 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    await renderRouter(
      { _layout: layout(fakeAuth(true), fetchImpl), index: () => null, log: LogScreen },
      { initialUrl: '/log?mode=text' },
    );

    await fireEvent.changeText(screen.getByLabelText(da.log.textLabel), 'to rugbrød');
    await fireEvent.press(screen.getByRole('button', { name: da.log.submit }));

    expect(await screen.findByText('Rugbrød, fuldkorn')).toBeTruthy();
    expect(screen.getByText('2 skiver ≈ 90 g')).toBeTruthy();
    expect(calls[0]?.url).toBe('https://api.test/api/log/parse');
    expect((calls[0]?.init.headers as Record<string, string>)['Cookie']).toBe(
      'better-auth.session_token=abc',
    );

    await fireEvent.press(screen.getByRole('button', { name: da.review.save }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]?.url).toBe('https://api.test/api/diary/entries');
    const saved = JSON.parse(String(calls[1]?.init.body)) as Record<string, unknown>;
    expect(saved).toMatchObject({
      aiRequestId: parse.aiRequestId,
      items: [
        {
          foodId: '6f1c1f3e-8c7a-4a43-9d8e-0e1f2a3b4c5d',
          grams: 90,
          unit: 'skive',
          unitCount: 2,
          logSource: 'text',
        },
      ],
    });
  });
});
