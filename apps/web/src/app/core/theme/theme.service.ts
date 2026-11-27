import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';

export type ThemePreference = 'system' | 'light' | 'dark';
export type EffectiveTheme = 'light' | 'dark';

export const THEME_PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark'];

/** localStorage key. Also read by the inline script in index.html (keep in sync). */
export const THEME_STORAGE_KEY = 'mundfuld.theme';

/** Browser UI colour per theme = the page surface (--color-surface). Keep in sync with index.html. */
export const THEME_COLORS: Record<EffectiveTheme, string> = {
  light: '#f3f5f3',
  dark: '#0e1412',
};

const DARK_QUERY = '(prefers-color-scheme: dark)';

function isPreference(v: unknown): v is ThemePreference {
  return v === 'system' || v === 'light' || v === 'dark';
}

/**
 * Light/dark theme. "system" follows prefers-color-scheme; "light"/"dark" set
 * data-theme on <html>, which overrides the media query in styles.css.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly doc = inject(DOCUMENT);
  private readonly win = this.doc.defaultView;

  private readonly pref = signal<ThemePreference>(this.readStored());
  private readonly systemDark = signal(false);

  readonly preference = this.pref.asReadonly();
  readonly effective = computed<EffectiveTheme>(() => {
    const p = this.pref();
    if (p !== 'system') return p;
    return this.systemDark() ? 'dark' : 'light';
  });

  constructor() {
    const mql = this.win?.matchMedia?.(DARK_QUERY);
    if (mql) {
      this.systemDark.set(mql.matches);
      const onChange = (e: MediaQueryListEvent) => this.systemDark.set(e.matches);
      mql.addEventListener?.('change', onChange);
      inject(DestroyRef).onDestroy(() => mql.removeEventListener?.('change', onChange));
    }
    effect(() => this.apply(this.pref()));
  }

  set(preference: ThemePreference): void {
    this.pref.set(preference);
    try {
      if (preference === 'system') this.win?.localStorage.removeItem(THEME_STORAGE_KEY);
      else this.win?.localStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch {
      // Storage blocked (private mode, disabled cookies): the choice lasts for this visit only.
    }
  }

  private readStored(): ThemePreference {
    try {
      const v = this.win?.localStorage.getItem(THEME_STORAGE_KEY);
      return isPreference(v) ? v : 'system';
    } catch {
      return 'system';
    }
  }

  private apply(preference: ThemePreference): void {
    const root = this.doc.documentElement;
    if (preference === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', preference);

    // index.html has one theme-color meta per colour scheme (media attribute).
    // An explicit choice sets both to that theme's colour; "system" restores them.
    for (const meta of Array.from(
      this.doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
    )) {
      const scheme: EffectiveTheme = meta.media.includes('dark') ? 'dark' : 'light';
      meta.content = THEME_COLORS[preference === 'system' ? scheme : preference];
    }
  }
}
