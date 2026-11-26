import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
import { DaNumberPipe } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';

/** Placeholder for the diary (M3): shows today's goals after onboarding. */
@Component({
  selector: 'app-today',
  imports: [DaNumberPipe],
  template: `
    <main class="page">
      <header class="flex items-center justify-between">
        <h1 class="text-2xl font-bold tracking-tight">{{ t.today.title }}</h1>
        <button type="button" class="btn-secondary min-h-11 text-sm" (click)="logout()">
          {{ t.auth.logout }}
        </button>
      </header>

      @if (profiles.profile(); as p) {
        <section class="card" data-testid="goals">
          <h2 class="muted text-sm font-semibold">{{ t.today.goal }}</h2>
          <p class="text-4xl font-bold">
            {{ p.kcalTarget | daNumber }}
            <span class="text-lg font-semibold">{{ t.units.kcal }}</span>
          </p>
          <dl class="mt-3 grid grid-cols-3 gap-2 text-sm">
            <div>
              <dt class="muted">{{ t.today.protein }}</dt>
              <dd class="font-semibold">{{ p.proteinGTarget | daNumber }} g</dd>
            </div>
            <div>
              <dt class="muted">{{ t.today.carbs }}</dt>
              <dd class="font-semibold">{{ p.carbsGTarget | daNumber }} g</dd>
            </div>
            <div>
              <dt class="muted">{{ t.today.fat }}</dt>
              <dd class="font-semibold">{{ p.fatGTarget | daNumber }} g</dd>
            </div>
          </dl>
        </section>
      }

      <p class="muted">{{ t.today.comingSoon }}</p>
    </main>
  `,
})
export class Today {
  protected readonly profiles = inject(ProfileService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly t = da;

  protected async logout(): Promise<void> {
    await this.auth.signOut();
    this.profiles.clear();
    await this.router.navigateByUrl('/login');
  }
}
