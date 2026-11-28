import { act, renderHook } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { createAuthService, type BetterAuthLike } from '@/lib/auth';
import { NOTICE_MS, useTransientNotice } from './diary-toast';

describe('useTransientNotice', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('hides a notice by itself, and a newer notice restarts the clock', async () => {
    const { result } = await renderHook(() => useTransientNotice());
    await act(async () => result.current.show('Slettet'));
    expect(result.current.notice?.message).toBe('Slettet');
    await act(async () => jest.advanceTimersByTime(NOTICE_MS - 100));
    await act(async () => result.current.show({ message: 'Gendannet ✓' }));
    await act(async () => jest.advanceTimersByTime(NOTICE_MS - 100));
    expect(result.current.notice?.message).toBe('Gendannet ✓');
    await act(async () => jest.advanceTimersByTime(200));
    expect(result.current.notice).toBeNull();
  });

  it('keeps a notice with an action while VoiceOver is on; plain notices still hide', async () => {
    const sr = jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    const { result } = await renderHook(() => useTransientNotice());
    await act(async () =>
      result.current.show({
        message: 'Rugbrød er slettet',
        action: { label: 'Fortryd', onPress: () => undefined },
      }),
    );
    await act(async () => jest.advanceTimersByTime(NOTICE_MS * 4));
    expect(result.current.notice?.message).toBe('Rugbrød er slettet');
    await act(async () => result.current.show('Gendannet'));
    await act(async () => jest.advanceTimersByTime(NOTICE_MS + 10));
    expect(result.current.notice).toBeNull();
    sr.mockRestore();
  });
});

describe('SessionUser demo fields', () => {
  function client(user: Record<string, unknown>): BetterAuthLike {
    return {
      getSession: async () => ({ data: { user: user as never }, error: null }),
    } as unknown as BetterAuthLike;
  }
  const base = {
    id: 'u1',
    name: 'Demo',
    email: 'd@demo.mundfuld.invalid',
    healthDataConsentAt: '2026-11-28T10:00:00.000Z',
    adultConfirmedAt: '2026-11-28T10:00:00.000Z',
  };

  it('reads isDemo and demoExpiresAt from get-session (like the web)', async () => {
    const u = await createAuthService(
      client({ ...base, isDemo: true, demoExpiresAt: '2026-11-29T10:00:00.000Z' }),
    ).getSession();
    expect(u).toMatchObject({ isDemo: true, demoExpiresAt: '2026-11-29T10:00:00.000Z' });
  });

  it('leaves real accounts unchanged', async () => {
    const u = await createAuthService(client({ ...base, isDemo: false })).getSession();
    expect(u).toEqual({ id: 'u1', name: 'Demo', email: base.email, needsConsent: false });
  });
});
