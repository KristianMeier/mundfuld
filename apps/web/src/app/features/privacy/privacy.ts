import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { da } from '../../shared/i18n/da';

/** Privacy page (SPEC.md 11). Public: it must be readable before sign-up. Text in da.privacy. */
@Component({
  selector: 'app-privacy',
  imports: [RouterLink],
  template: `
    <main class="page">
      <header>
        <a
          class="link inline-flex min-h-11 items-center text-sm"
          [routerLink]="auth.isLoggedIn() ? '/indstillinger' : '/login'"
          >{{ t.back }}</a
        >
        <h1 class="mt-2 text-2xl font-bold tracking-tight">{{ t.title }}</h1>
        <p class="muted mt-1 text-sm">{{ t.updated }}</p>
      </header>
      <p>{{ t.intro }}</p>
      @for (s of t.sections; track s.id) {
        <section class="card" [attr.aria-labelledby]="'privacy-' + s.id">
          <h2 [id]="'privacy-' + s.id" class="text-lg font-semibold">{{ s.title }}</h2>
          <ul class="mt-2 flex list-disc flex-col gap-2 pl-5">
            @for (item of s.items; track $index) {
              <li>{{ item }}</li>
            }
          </ul>
        </section>
      }
    </main>
  `,
})
export class Privacy {
  protected readonly auth = inject(AuthService);
  protected readonly t = da.privacy;

  constructor() {
    void this.auth.ensureLoaded();
  }
}
