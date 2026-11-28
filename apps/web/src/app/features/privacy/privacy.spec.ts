import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { Privacy } from './privacy';

describe('Privacy', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Privacy],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { isLoggedIn: computed(() => false), ensureLoaded: vi.fn() },
        },
      ],
    }).compileComponents();
  });

  function render() {
    const fixture = TestBed.createComponent(Privacy);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('names the processors, the EU location, retention and rights (SPEC.md 11)', () => {
    const text = render().textContent ?? '';
    for (const word of [
      'Anthropic',
      'ElevenLabs',
      'Open Food Facts',
      'Vercel',
      'Neon',
      'Frankfurt',
      '30 dage',
      '24 timer',
      'samtykke',
      'Eksportér mine data',
      'Slet konto',
      'localStorage',
    ]) {
      expect(text, word).toContain(word);
    }
    expect(text).toMatch(/Vi gemmer ikke billeder og lyd/);
    expect(text).toMatch(/Log uden net/);
    expect(text).toMatch(/widgetten/);
    expect(text).toContain('Fødevaredatabanken (DTU)');
  });

  it('says what a household shares: first name and the meals you choose, never email', () => {
    const text = render().textContent ?? '';
    expect(text).toContain('Fælles aftensmad (husstand)');
    expect(text).toMatch(/ser kun dit fornavn – aldrig din email/);
    expect(text).toMatch(/Intet gemmes i en andens dagbog/);
    expect(text).toContain('3 dage');
    expect(text).toContain('Demo-konti kan ikke være med i en husstand');
  });

  it('has one h1 and a heading per section, and links back to login when logged out', () => {
    const el = render();
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    expect(el.querySelectorAll('section h2').length).toBeGreaterThanOrEqual(8);
    expect(el.querySelector('header a')?.getAttribute('href')).toBe('/login');
  });

  it('has a #kontakt anchor (the App Store support URL)', () => {
    const el = render();
    expect(el.querySelector('section#kontakt h2')?.textContent).toContain('Kontakt');
  });
});
