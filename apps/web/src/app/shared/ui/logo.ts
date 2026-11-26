import { Component, computed, inject, input } from '@angular/core';
import { ThemeService } from '../../core/theme/theme.service';
import { da } from '../i18n/da';

/** Intrinsic sizes of the files in public/ (both exported at 96 px height for 2x screens). */
const LOGOS = {
  light: { src: 'logo-light.png', width: 447, height: 96 },
  dark: { src: 'logo-dark.png', width: 407, height: 96 },
} as const;

/** The Mundfuld logo (mark + wordmark) in the variant for the current theme. */
@Component({
  selector: 'app-logo',
  host: { class: 'inline-flex' },
  template: `
    <img
      class="block w-auto max-w-full"
      [src]="logo().src"
      [attr.width]="logo().width"
      [attr.height]="logo().height"
      [style.height.px]="height()"
      [alt]="alt"
      decoding="async"
    />
  `,
})
export class Logo {
  /** Display height in CSS pixels. */
  readonly height = input(32);

  private readonly theme = inject(ThemeService);
  protected readonly logo = computed(() => LOGOS[this.theme.effective()]);
  protected readonly alt = da.appName;
}
