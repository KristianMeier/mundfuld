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
    expect(text).toMatch(/Billeder og lydoptagelser gemmes aldrig/);
  });

  it('has one h1 and a heading per section, and links back to login when logged out', () => {
    const el = render();
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    expect(el.querySelectorAll('section h2').length).toBeGreaterThanOrEqual(8);
    expect(el.querySelector('header a')?.getAttribute('href')).toBe('/login');
  });
});
