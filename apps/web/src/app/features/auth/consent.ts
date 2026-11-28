import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
import { OfflineQueueService } from '../../core/offline/offline-queue.service';
import { da } from '../../shared/i18n/da';
import { AuthShell } from './auth-shell';

/**
 * /samtykke: a user created through Google or Apple never saw the sign-up form, so they give
 * the same consent and 18+ confirmation here (same texts) before they can use the app.
 * "Log ud" leaves without accepting.
 */
@Component({
  selector: 'app-consent',
  imports: [ReactiveFormsModule, RouterLink, AuthShell],
  template: `
    <app-auth-shell>
      <form class="card flex flex-col gap-4" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <h2 class="heading text-xl">{{ t.auth.consentTitle }}</h2>
        <p class="muted text-sm">{{ t.auth.consentIntro }}</p>

        @if (error()) {
          <p class="alert" role="alert">{{ error() }}</p>
        }

        <label class="choice items-start">
          <input type="checkbox" formControlName="healthDataConsent" class="mt-0.5" />
          <span class="text-sm">{{ t.auth.consent }}</span>
        </label>
        @if (showError('healthDataConsent')) {
          <p class="field-error -mt-2">{{ t.auth.errors.consentRequired }}</p>
        }
        <p class="-mt-2 text-sm">
          <a class="link inline-flex min-h-11 items-center" routerLink="/privatliv">{{
            t.auth.consentPrivacyLink
          }}</a>
        </p>

        <label class="choice">
          <input type="checkbox" formControlName="isAdult" />
          <span class="text-sm">{{ t.auth.adult }}</span>
        </label>
        @if (showError('isAdult')) {
          <p class="field-error -mt-2">{{ t.auth.errors.adultRequired }}</p>
        }

        <button class="btn-primary" type="submit" [disabled]="busy()" data-testid="consent-submit">
          {{ busy() ? t.auth.consentSaving : t.auth.consentButton }}
        </button>
      </form>

      <p class="text-center">
        <button
          type="button"
          class="btn-quiet"
          data-testid="consent-logout"
          [disabled]="busy()"
          (click)="logout()"
        >
          {{ t.auth.logout }}
        </button>
      </p>
    </app-auth-shell>
  `,
})
export class Consent {
  private readonly auth = inject(AuthService);
  private readonly profiles = inject(ProfileService);
  private readonly offlineQueue = inject(OfflineQueueService);
  private readonly router = inject(Router);

  protected readonly t = da;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly submitted = signal(false);

  protected readonly form = inject(NonNullableFormBuilder).group({
    healthDataConsent: [false, Validators.requiredTrue],
    isAdult: [false, Validators.requiredTrue],
  });

  protected showError(name: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.error.set(null);
    if (this.form.invalid) return;
    this.busy.set(true);
    try {
      await this.auth.acceptConsent();
      // "/" sends a new user without a profile on to /onboarding (onboardedGuard).
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : da.common.genericError);
    } finally {
      this.busy.set(false);
    }
  }

  protected async logout(): Promise<void> {
    this.busy.set(true);
    try {
      await this.auth.signOut();
    } catch {
      // Signed out locally anyway (AuthService.signOut clears the user in `finally`).
    }
    this.profiles.clear();
    void this.offlineQueue.clear().catch(() => undefined);
    this.busy.set(false);
    await this.router.navigateByUrl('/login');
  }
}
