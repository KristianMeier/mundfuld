import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { da } from '../../shared/i18n/da';
import { Signup } from './signup';

const noProviders = () => Promise.resolve({ google: false, apple: false });

describe('Signup', () => {
  const signUp = vi.fn().mockResolvedValue(undefined);

  beforeEach(async () => {
    signUp.mockClear();
    await TestBed.configureTestingModule({
      imports: [Signup],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { signUp, providers: noProviders } },
      ],
    }).compileComponents();
  });

  function setup() {
    const fixture = TestBed.createComponent(Signup);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const type = (id: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const checkboxes = () => el.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
    const submit = async () => {
      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { el, type, checkboxes, submit };
  }

  it('does not send anything without consent and 18+ confirmation', async () => {
    const { el, type, submit } = setup();
    type('name', 'Sofie');
    type('email', 'sofie@example.com');
    type('password', 'langt-kodeord');
    await submit();
    expect(signUp).not.toHaveBeenCalled();
    expect(el.textContent).toContain(da.auth.errors.consentRequired);
    expect(el.textContent).toContain(da.auth.errors.adultRequired);
  });

  it('rejects passwords shorter than 10 characters', async () => {
    const { el, type, submit } = setup();
    type('password', 'kort');
    await submit();
    expect(el.textContent).toContain(da.auth.errors.passwordShort);
    expect(signUp).not.toHaveBeenCalled();
  });

  it('sends consent and age with the sign-up', async () => {
    const { type, checkboxes, submit } = setup();
    type('name', ' Sofie ');
    type('email', 'sofie@example.com');
    type('password', 'langt-kodeord');
    checkboxes().forEach((c) => c.click());
    await submit();
    expect(signUp).toHaveBeenCalledWith({
      name: 'Sofie',
      email: 'sofie@example.com',
      password: 'langt-kodeord',
      healthDataConsent: true,
      isAdult: true,
    });
  });

  it('shows the server error in Danish', async () => {
    signUp.mockRejectedValueOnce(new Error(da.auth.errors.userExists));
    const { el, type, checkboxes, submit } = setup();
    type('name', 'Sofie');
    type('email', 'sofie@example.com');
    type('password', 'langt-kodeord');
    checkboxes().forEach((c) => c.click());
    await submit();
    expect(el.querySelector('[role=alert]')?.textContent).toContain(da.auth.errors.userExists);
  });
});
