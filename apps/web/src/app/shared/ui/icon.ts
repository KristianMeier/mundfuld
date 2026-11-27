import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { type IconName, iconSvg } from '@mundfuld/shared';

/**
 * A decorative Lucide icon (packages/shared/src/icons.ts) drawn in the current text colour.
 * Always aria-hidden: the button or link around it carries the accessible name.
 */
@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'inline-flex shrink-0',
    'aria-hidden': 'true',
    '[innerHTML]': 'svg()',
  },
  template: '',
})
export class Icon {
  private readonly sanitizer = inject(DomSanitizer);
  readonly name = input.required<IconName>();
  readonly size = input(20);
  readonly stroke = input(2);
  /** The markup is a constant from the shared icon set, never user input. */
  protected readonly svg = computed(() =>
    this.sanitizer.bypassSecurityTrustHtml(
      iconSvg(this.name(), this.size(), 'currentColor', this.stroke()),
    ),
  );
}
