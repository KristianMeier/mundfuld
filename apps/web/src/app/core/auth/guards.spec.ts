import { TestBed } from '@angular/core/testing';
import {
  type ActivatedRouteSnapshot,
  type CanActivateFn,
  type RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { ProfileService } from '../api/profile.service';
import { AuthService } from './auth.service';
import { authGuard, consentGuard, guestGuard, onboardedGuard } from './guards';

// Runs the guards exactly like the router does, so an inject() after `await`
// (NG0203) would fail here too.
async function run(guard: CanActivateFn): Promise<string | true> {
  const result = await TestBed.runInInjectionContext(() =>
    guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
  );
  return result instanceof UrlTree ? result.toString() : (result as true);
}

function setup(user: object | null, profile: object | null | Error) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: { ensureLoaded: () => Promise.resolve(user) } },
      {
        provide: ProfileService,
        useValue: {
          load: () =>
            profile instanceof Error ? Promise.reject(profile) : Promise.resolve(profile),
        },
      },
    ],
  });
}

const AT = '2026-11-28T10:00:00.000Z';
const consented = { id: '1', healthDataConsentAt: AT, adultConfirmedAt: AT };

describe('guards', () => {
  it('authGuard sends guests to /login', async () => {
    setup(null, null);
    expect(await run(authGuard)).toBe('/login');
  });

  it('authGuard lets logged-in users with consent through', async () => {
    setup(consented, null);
    expect(await run(authGuard)).toBe(true);
  });

  it('authGuard sends a Google/Apple user without consent to /samtykke', async () => {
    setup({ id: '1', healthDataConsentAt: null, adultConfirmedAt: null }, null);
    expect(await run(authGuard)).toBe('/samtykke');
  });

  it('consentGuard is only for signed-in users who still need it', async () => {
    setup({ id: '1', healthDataConsentAt: null, adultConfirmedAt: null }, null);
    expect(await run(consentGuard)).toBe(true);
    TestBed.resetTestingModule();
    setup(consented, null);
    expect(await run(consentGuard)).toBe('/');
    TestBed.resetTestingModule();
    setup(null, null);
    expect(await run(consentGuard)).toBe('/login');
  });

  it('guestGuard sends logged-in users to the app', async () => {
    setup({ id: '1' }, null);
    expect(await run(guestGuard)).toBe('/');
  });

  it('onboardedGuard sends users without a profile to /onboarding', async () => {
    setup({ id: '1' }, null);
    expect(await run(onboardedGuard)).toBe('/onboarding');
  });

  it('onboardedGuard lets onboarded users through and handles errors', async () => {
    setup({ id: '1' }, { kcalTarget: 2000 });
    expect(await run(onboardedGuard)).toBe(true);
    TestBed.resetTestingModule();
    setup({ id: '1' }, new Error('401'));
    expect(await run(onboardedGuard)).toBe('/login');
  });
});
