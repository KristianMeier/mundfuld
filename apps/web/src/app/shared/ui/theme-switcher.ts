import { Component, inject } from '@angular/core';
import {
  THEME_PREFERENCES,
  type ThemePreference,
  ThemeService,
} from '../../core/theme/theme.service';
import { da } from '../i18n/da';

/** Compact theme select: System / Lys / Mørk. */
@Component({
  selector: 'app-theme-switcher',
  host: { class: 'inline-flex' },
  template: `
    <label class="sr-only" for="theme-select">{{ t.label }}</label>
    <select
      id="theme-select"
      class="min-h-9 cursor-pointer rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-raised)] px-2 text-sm text-[var(--color-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
      [title]="t.label"
      [value]="theme.preference()"
      (change)="onChange($event)"
      data-testid="theme-select"
    >
      @for (p of options; track p) {
        <option [value]="p" [selected]="p === theme.preference()">{{ t[p] }}</option>
      }
    </select>
  `,
})
export class ThemeSwitcher {
  protected readonly theme = inject(ThemeService);
  protected readonly t = da.theme;
  protected readonly options = THEME_PREFERENCES;

  protected onChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as ThemePreference;
    if (THEME_PREFERENCES.includes(value)) this.theme.set(value);
  }
}
