import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
import { da } from '../../shared/i18n/da';
import { Consent } from './consent';

describe('Consent (/samtykke)', () => {
  const acceptConsent = vi.fn();
  const signOut = vi.fn();
  const clear = vi.fn();

  beforeEach(async () => {
    acceptConsent.mockReset().mockResolvedValue(undefined);
    signOut.mockReset().mockResolvedValue(undefined);
    clear.mockReset();
    await TestBed.configureTestingModule({
      imports: [Consent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { acceptConsent, signOut } },
        { provide: ProfileService, useValue: { clear } },
      ],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  function setup() {
    const fixture = TestBed.createComponent(Consent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const checkboxes = () => el.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
    const submit = async () => {
      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { el, checkboxes, submit, fixture };
  }

  it('shows the same consent and 18+ texts as sign-up, with the privacy link', () => {
    const { el, checkboxes } = setup();
    expect(checkboxes()).toHaveLength(2);
    expect(el.textContent).toContain(da.auth.consent);
    expect(el.textContent).toContain(da.auth.adult);
    expect(el.querySelector('a[href="/privatliv"]')?.textContent?.trim()).toBe(
      da.auth.consentPrivacyLink,
    );
    expect(el.querySelector('[data-testid=consent-logout]')?.textContent?.trim()).toBe(
      da.auth.logout,
    );
  });

  it('requires both boxes before saving', async () => {
    const { el, checkboxes, submit } = setup();
    await submit();
    expect(acceptConsent).not.toHaveBeenCalled();
    expect(el.textContent).toContain(da.auth.errors.consentRequired);
    expect(el.textContent).toContain(da.auth.errors.adultRequired);

    checkboxes()[0]!.click();
    await submit();
    expect(acceptConsent).not.toHaveBeenCalled();
  });

  it('saves the consent and opens the app', async () => {
    const { checkboxes, submit } = setup();
    checkboxes()[0]!.click();
    checkboxes()[1]!.click();
    await submit();
    expect(acceptConsent).toHaveBeenCalledOnce();
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('shows an error and stays when saving fails', async () => {
    acceptConsent.mockRejectedValue(new Error(da.common.networkError));
    const { el, checkboxes, submit } = setup();
    checkboxes()[0]!.click();
    checkboxes()[1]!.click();
    await submit();
    expect(el.querySelector('[role=alert]')?.textContent).toContain(da.common.networkError);
    expect(TestBed.inject(Router).navigateByUrl).not.toHaveBeenCalled();
  });

  it('"Log ud" signs out without accepting', async () => {
    const { el, fixture } = setup();
    el.querySelector<HTMLButtonElement>('[data-testid=consent-logout]')!.click();
    await fixture.whenStable();
    expect(signOut).toHaveBeenCalledOnce();
    expect(clear).toHaveBeenCalled();
    expect(acceptConsent).not.toHaveBeenCalled();
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/login');
  });
});
