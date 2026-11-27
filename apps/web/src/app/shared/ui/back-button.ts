import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from './icon';

/** Round back button left of a sub-page title (DESIGN.md "Screen header"). */
@Component({
  selector: 'app-back-button',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a
      class="icon-btn"
      [routerLink]="link()"
      [queryParams]="queryParams()"
      [attr.aria-label]="label().replace('← ', '')"
      data-testid="back"
    >
      <app-icon name="chevronLeft" />
    </a>
  `,
})
export class BackButton {
  readonly link = input<string>('/');
  readonly queryParams = input<Record<string, string | null | undefined> | null>(null);
  readonly label = input.required<string>();
}
