import { Component, computed, inject, input } from '@angular/core';
import { ThemeService } from '../../core/theme/theme.service';
import { da } from '../i18n/da';

/** Intrinsic sizes of the files in public/ (both exported at 96 px height for 2x screens). */
const LOGOS = {
  light: { src: 'logo-light.png', width: 447, height: 96 },
  dark: { src: 'logo-dark.png', width: 407, height: 96 },
} as const;

/**
 * The Mundfuld logo (mark + wordmark) in the variant for the current theme.
 *
 * With the "System" choice the browser picks the variant itself via <picture> + a
 * prefers-color-scheme <source>, so the logo switches together with the CSS colours when the
 * phone changes to dark mode while the page is open (a JS media listener is not fired reliably
 * in every browser). An explicit Lys/Mørk choice uses that variant directly.
 */
@Component({
  selector: 'app-logo',
  host: { class: 'inline-flex' },
  template: `
    @if (preference() === 'system') {
      <picture class="contents">
        <source [attr.srcset]="logos.dark.src" media="(prefers-color-scheme: dark)" />
        <img
          class="block w-auto max-w-full"
          [src]="logos.light.src"
          [attr.width]="logos.light.width"
          [attr.height]="logos.light.height"
          [style.height.px]="height()"
          [alt]="alt"
          decoding="async"
        />
      </picture>
    } @else {
      <img
        class="block w-auto max-w-full"
        [src]="fixed().src"
        [attr.width]="fixed().width"
        [attr.height]="fixed().height"
        [style.height.px]="height()"
        [alt]="alt"
        decoding="async"
      />
    }
  `,
})
export class Logo {
  /** Display height in CSS pixels. */
  readonly height = input(32);

  private readonly theme = inject(ThemeService);
  protected readonly logos = LOGOS;
  protected readonly preference = this.theme.preference;
  protected readonly fixed = computed(() => LOGOS[this.theme.effective()]);
  protected readonly alt = da.appName;
}
