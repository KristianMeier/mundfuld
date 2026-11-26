import { TestBed } from '@angular/core/testing';
import { fakeColorScheme } from '../../core/theme/fake-color-scheme.testing';
import { ThemeService } from '../../core/theme/theme.service';
import { Logo } from './logo';
import { ThemeSwitcher } from './theme-switcher';

describe('Logo and ThemeSwitcher', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  afterEach(() => document.documentElement.removeAttribute('data-theme'));

  function renderLogo() {
    const fixture = TestBed.createComponent(Logo);
    fixture.componentRef.setInput('height', 48);
    fixture.detectChanges();
    const img = () => (fixture.nativeElement as HTMLElement).querySelector('img')!;
    return { fixture, img };
  }

  it('with System, lets the browser pick the variant via <picture> (follows live OS changes)', () => {
    fakeColorScheme(false);
    const { fixture, img } = renderLogo();
    const source = (fixture.nativeElement as HTMLElement).querySelector('picture source')!;
    expect(source.getAttribute('srcset')).toBe('logo-dark.png');
    expect(source.getAttribute('media')).toBe('(prefers-color-scheme: dark)');
    expect(img().getAttribute('src')).toBe('logo-light.png');
    expect(img().alt).toBe('Mundfuld.app');
    expect(img().style.height).toBe('48px');
  });

  it('uses the dark variant directly for an explicit Mørk choice', () => {
    fakeColorScheme(false);
    const { fixture, img } = renderLogo();
    TestBed.inject(ThemeService).set('dark');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('picture')).toBeNull();
    expect(img().getAttribute('src')).toBe('logo-dark.png');
  });

  it('follows an explicit choice over the system setting', () => {
    fakeColorScheme(true);
    const { fixture, img } = renderLogo();
    TestBed.inject(ThemeService).set('light');
    fixture.detectChanges();
    expect(img().getAttribute('src')).toBe('logo-light.png');
  });

  it('switcher lists System/Lys/Mørk and changes the theme', () => {
    fakeColorScheme(false);
    const switcher = TestBed.createComponent(ThemeSwitcher);
    const logo = renderLogo();
    switcher.detectChanges();
    const el = switcher.nativeElement as HTMLElement;
    const select = el.querySelector<HTMLSelectElement>('select')!;
    expect(el.querySelector('label')?.textContent?.trim()).toBe('Tema');
    expect(el.querySelector('label')?.getAttribute('for')).toBe(select.id);
    expect(Array.from(select.options).map((o) => o.textContent?.trim())).toEqual([
      'System',
      'Lys',
      'Mørk',
    ]);
    expect(select.value).toBe('system');

    select.value = 'dark';
    select.dispatchEvent(new Event('change'));
    switcher.detectChanges();
    TestBed.tick();
    logo.fixture.detectChanges();

    expect(TestBed.inject(ThemeService).preference()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('mundfuld.theme')).toBe('dark');
    expect(logo.img().getAttribute('src')).toBe('logo-dark.png');
  });
});
