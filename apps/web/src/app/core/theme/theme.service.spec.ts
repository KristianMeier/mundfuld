import { TestBed } from '@angular/core/testing';
import { fakeColorScheme } from './fake-color-scheme.testing';
import { THEME_COLORS, THEME_STORAGE_KEY, ThemeService } from './theme.service';

function addThemeMetas() {
  for (const scheme of ['light', 'dark']) {
    const m = document.createElement('meta');
    m.name = 'theme-color';
    m.media = `(prefers-color-scheme: ${scheme})`;
    m.content = 'x';
    document.head.appendChild(m);
  }
}

const metaContents = () =>
  Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')).map(
    (m) => m.content,
  );

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.head.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
    addThemeMetas();
    fakeColorScheme(false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.removeAttribute('data-theme');
  });

  it('defaults to system and follows prefers-color-scheme', () => {
    const scheme = fakeColorScheme(true);
    const svc = TestBed.inject(ThemeService);
    TestBed.tick();
    expect(svc.preference()).toBe('system');
    expect(svc.effective()).toBe('dark');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(metaContents()).toEqual([THEME_COLORS.light, THEME_COLORS.dark]);

    scheme.flip(false);
    expect(svc.effective()).toBe('light');
  });

  it('applies and persists an explicit choice', () => {
    const svc = TestBed.inject(ThemeService);
    svc.set('dark');
    TestBed.tick();
    expect(svc.effective()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(metaContents()).toEqual([THEME_COLORS.dark, THEME_COLORS.dark]);

    svc.set('light');
    TestBed.tick();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(metaContents()).toEqual([THEME_COLORS.light, THEME_COLORS.light]);

    svc.set('system');
    TestBed.tick();
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(metaContents()).toEqual([THEME_COLORS.light, THEME_COLORS.dark]);
  });

  it('restores the stored choice on start and ignores junk', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    fakeColorScheme(true);
    const svc = TestBed.inject(ThemeService);
    TestBed.tick();
    expect(svc.preference()).toBe('light');
    expect(svc.effective()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    TestBed.resetTestingModule();
    localStorage.setItem(THEME_STORAGE_KEY, 'purple');
    expect(TestBed.inject(ThemeService).preference()).toBe('system');
  });

  it('survives localStorage throwing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const svc = TestBed.inject(ThemeService);
    expect(svc.preference()).toBe('system');
    expect(() => svc.set('dark')).not.toThrow();
    TestBed.tick();
    expect(svc.effective()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('works without matchMedia', () => {
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: undefined });
    const svc = TestBed.inject(ThemeService);
    expect(svc.effective()).toBe('light');
  });
});
