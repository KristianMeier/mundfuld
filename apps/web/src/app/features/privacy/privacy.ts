import { Component, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { da } from '../../shared/i18n/da';
import { BackButton } from '../../shared/ui/back-button';

/** Privacy page (SPEC.md 11). Public: it must be readable before sign-up. Text in da.privacy. */
@Component({
  selector: 'app-privacy',
  imports: [BackButton],
  template: `
    <main class="page">
      <header>
        <div class="flex items-center gap-3">
          <app-back-button
            [link]="auth.isLoggedIn() ? '/indstillinger' : '/login'"
            [label]="t.back"
          />
          <h1 class="title">{{ t.title }}</h1>
        </div>
        <p class="muted mt-1 text-sm">{{ t.updated }}</p>
      </header>
      <p>{{ t.intro }}</p>
      @for (s of t.sections; track s.id) {
        <section class="card scroll-mt-4" [id]="s.id" [attr.aria-labelledby]="'privacy-' + s.id">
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
