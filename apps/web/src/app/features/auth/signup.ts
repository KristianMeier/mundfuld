import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { da } from '../../shared/i18n/da';
import { Logo } from '../../shared/ui/logo';

export const MIN_PASSWORD_LENGTH = 10;

@Component({
  selector: 'app-signup',
  imports: [ReactiveFormsModule, RouterLink, Logo],
  template: `
    <main class="page justify-center">
      <header>
        <h1><app-logo [height]="48" /></h1>
        <p class="muted mt-1">{{ t.tagline }}</p>
      </header>

      <form class="card flex flex-col gap-4" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <h2 class="text-xl font-semibold">{{ t.auth.signupTitle }}</h2>

        @if (error()) {
          <p class="alert" role="alert">{{ error() }}</p>
        }

        <div>
          <label class="label" for="name">{{ t.auth.name }}</label>
          <input
            id="name"
            class="input"
            autocomplete="given-name"
            formControlName="name"
            [attr.aria-invalid]="showError('name')"
          />
          @if (showError('name')) {
            <p class="field-error">{{ t.auth.errors.required }}</p>
          }
        </div>

        <div>
          <label class="label" for="email">{{ t.auth.email }}</label>
          <input
            id="email"
            class="input"
            type="email"
            autocomplete="email"
            formControlName="email"
            [attr.aria-invalid]="showError('email')"
          />
          @if (showError('email')) {
            <p class="field-error">{{ t.auth.errors.email }}</p>
          }
        </div>

        <div>
          <label class="label" for="password">{{ t.auth.password }}</label>
          <input
            id="password"
            class="input"
            type="password"
            autocomplete="new-password"
            formControlName="password"
            aria-describedby="password-hint"
            [attr.aria-invalid]="showError('password')"
          />
          <p id="password-hint" class="muted mt-1 text-sm">{{ t.auth.passwordHint }}</p>
          @if (showError('password')) {
            <p class="field-error">{{ t.auth.errors.passwordShort }}</p>
          }
        </div>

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

        <button class="btn-primary" type="submit" [disabled]="busy()">
          {{ busy() ? t.common.loading : t.auth.signupButton }}
        </button>
      </form>

      <p class="text-center">
        <a class="link inline-flex min-h-11 items-center" routerLink="/login">{{
          t.auth.toLogin
        }}</a>
      </p>
    </main>
  `,
})
export class Signup {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly t = da;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly submitted = signal(false);

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(MIN_PASSWORD_LENGTH)]],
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
      const v = this.form.getRawValue();
      await this.auth.signUp({ ...v, name: v.name.trim(), email: v.email.trim() });
      await this.router.navigateByUrl('/onboarding');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : da.common.genericError);
    } finally {
      this.busy.set(false);
    }
  }
}
