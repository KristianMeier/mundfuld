import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { da } from '../../shared/i18n/da';

/** Placeholder for the privacy page (SPEC.md 11). M9 replaces the content. Public route. */
@Component({
  selector: 'app-privacy',
  imports: [RouterLink],
  template: `
    <main class="page">
      <header>
        <a class="link inline-flex min-h-11 items-center text-sm" routerLink="/">{{ t.back }}</a>
        <h1 class="mt-2 text-2xl font-bold tracking-tight">{{ t.title }}</h1>
      </header>
      <p class="muted">{{ t.placeholder }}</p>
    </main>
  `,
})
export class Privacy {
  protected readonly t = da.privacy;
}
