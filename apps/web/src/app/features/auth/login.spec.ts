import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { da } from '../../shared/i18n/da';
import { Login } from './login';

const noProviders = () => Promise.resolve({ google: false, apple: false });

describe('Login – demo (F12)', () => {
  const startDemo = vi.fn();
  const signIn = vi.fn();

  beforeEach(async () => {
    startDemo.mockReset().mockResolvedValue(undefined);
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { startDemo, signIn, providers: noProviders } },
      ],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  async function setup() {
    const fixture = TestBed.createComponent(Login);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const click = async () => {
      (el.querySelector('[data-testid=demo-start]') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { el, click };
  }

  it('offers "Prøv uden at oprette konto" and says what the demo is', async () => {
    const { el } = await setup();
    const button = el.querySelector('[data-testid=demo-start]');
    expect(button?.textContent?.trim()).toBe(da.auth.demoButton);
    expect(el.querySelector('#demo-consent')?.textContent).toContain('24 timer');
    expect(el.querySelector('#demo-consent a')?.getAttribute('href')).toBe('/privatliv');
  });

  it('links to "Sådan virker AI’en" and the privacy page in the footer', async () => {
    const { el } = await setup();
    const links = [...el.querySelectorAll('[data-testid=login-footer] a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/saadan-virker-det', '/privatliv']);
    expect(links[0]?.textContent?.trim()).toBe(da.howItWorks.title);
  });

  it('starts the demo with the local date and opens the diary', async () => {
    const { click } = await setup();
    await click();
    expect(startDemo).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('shows the Danish error when the demo cannot start', async () => {
    startDemo.mockRejectedValue(new Error('Demoen er meget brugt lige nu.'));
    const { el, click } = await setup();
    await click();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Demoen er meget brugt');
    expect(TestBed.inject(Router).navigateByUrl).not.toHaveBeenCalled();
  });

  function submitDemoLogin() {
    const fixture = TestBed.createComponent(Login);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    for (const id of ['email', 'password']) {
      const input = el.querySelector<HTMLInputElement>('#' + id)!;
      input.value = 'demo';
      input.dispatchEvent(new Event('input'));
    }
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    return { fixture, el };
  }

  it('"demo" / "demo" asks for the demo consent first, then starts a fresh demo', async () => {
    const { fixture, el } = submitDemoLogin();
    await fixture.whenStable();
    fixture.detectChanges();
    // Nothing starts before the consent text has been shown and confirmed.
    expect(startDemo).not.toHaveBeenCalled();
    const confirm = el.querySelector('[data-testid=demo-confirm]');
    expect(confirm?.textContent).toContain(da.auth.demoConsent);
    expect(confirm?.textContent).toContain('Anthropic (Claude)');
    expect(confirm?.querySelector('a')?.getAttribute('href')).toBe('/privatliv');
    (el.querySelector('[data-testid=demo-confirm-start]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(startDemo).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(signIn).not.toHaveBeenCalled();
    expect(el.querySelector('[role=alert]')).toBeNull();
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('"demo" / "demo" then "Annuller" closes the confirm step without starting a demo', async () => {
    const { fixture, el } = submitDemoLogin();
    await fixture.whenStable();
    fixture.detectChanges();
    (el.querySelector('[data-testid=demo-confirm-cancel]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid=demo-confirm]')).toBeNull();
    expect(startDemo).not.toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();
  });
});

describe('Login – Google/Apple', () => {
  async function render(providers: { google: boolean; apple: boolean }, error?: string) {
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { providers: () => Promise.resolve(providers), signInSocial: vi.fn() },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(Login);
    if (error) fixture.componentRef.setInput('error', error);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('hides the buttons when no provider is configured', async () => {
    const el = await render({ google: false, apple: false });
    expect(el.querySelector('[data-testid^=social-]')).toBeNull();
  });

  it('shows the configured buttons', async () => {
    const el = await render({ google: true, apple: true });
    expect(el.querySelector('[data-testid=social-google]')).not.toBeNull();
    expect(el.querySelector('[data-testid=social-apple]')).not.toBeNull();
  });

  it('explains a failed provider login from ?error=', async () => {
    const el = await render({ google: true, apple: false }, 'account_not_linked');
    expect(el.querySelector('[data-testid=social-error]')?.textContent).toContain(
      da.auth.errors.accountNotLinked,
    );
  });
});
