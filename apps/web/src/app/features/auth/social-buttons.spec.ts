import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AuthProviders } from '@mundfuld/shared';
import { AuthService } from '../../core/auth/auth.service';
import { da } from '../../shared/i18n/da';
import { SocialButtons } from './social-buttons';

@Component({
  imports: [SocialButtons],
  template: '<app-social-buttons [showConsentNote]="note" />',
})
class Host {
  note = false;
}

describe('SocialButtons', () => {
  const signInSocial = vi.fn();

  async function setup(providers: AuthProviders, note = false) {
    signInSocial.mockReset().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        {
          provide: AuthService,
          useValue: { providers: () => Promise.resolve(providers), signInSocial },
        },
      ],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.note = note;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el };
  }

  it('shows nothing when the server has no keys', async () => {
    const { el } = await setup({ google: false, apple: false });
    expect(el.querySelector('[data-testid=social-google]')).toBeNull();
    expect(el.querySelector('[data-testid=social-apple]')).toBeNull();
    expect(el.textContent?.trim()).toBe('');
  });

  it('shows only the configured provider', async () => {
    const { el } = await setup({ google: true, apple: false });
    expect(el.querySelector('[data-testid=social-google]')?.textContent?.trim()).toBe(
      da.auth.google,
    );
    expect(el.querySelector('[data-testid=social-apple]')).toBeNull();
  });

  it('shows both with Danish labels and the "eller" divider', async () => {
    const { el } = await setup({ google: true, apple: true });
    expect(el.querySelector('[data-testid=social-apple]')?.textContent?.trim()).toBe(da.auth.apple);
    expect(el.querySelector('[data-testid=social-google]')).not.toBeNull();
    expect(el.textContent).toContain(da.auth.or);
    expect(el.querySelector('[data-testid=social-consent-note]')).toBeNull();
  });

  it('says on sign-up that consent comes next', async () => {
    const { el } = await setup({ google: true, apple: false }, true);
    expect(el.querySelector('[data-testid=social-consent-note]')?.textContent?.trim()).toBe(
      da.auth.socialConsentNote,
    );
  });

  it('starts the provider flow on click', async () => {
    const { el, fixture } = await setup({ google: true, apple: true });
    el.querySelector<HTMLButtonElement>('[data-testid=social-apple]')!.click();
    await fixture.whenStable();
    expect(signInSocial).toHaveBeenCalledWith('apple');
  });

  it('shows the Danish error when the flow cannot start', async () => {
    const { el, fixture } = await setup({ google: true, apple: false });
    signInSocial.mockRejectedValue(new Error(da.auth.errors.socialFailed));
    el.querySelector<HTMLButtonElement>('[data-testid=social-google]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[role=alert]')?.textContent).toContain(da.auth.errors.socialFailed);
    expect(el.querySelector<HTMLButtonElement>('[data-testid=social-google]')!.disabled).toBe(
      false,
    );
  });
});
