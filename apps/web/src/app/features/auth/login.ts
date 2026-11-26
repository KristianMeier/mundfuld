import { Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { localDateString } from '../../shared/format/date';
import { da } from '../../shared/i18n/da';
import { Logo } from '../../shared/ui/logo';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, Logo],
  template: `
    <main class="page justify-center">
      <header>
        <h1><app-logo [height]="48" /></h1>
        <p class="muted mt-1">{{ t.tagline }}</p>
      </header>

      @if (slettet() === '1') {
        <p class="card text-sm" role="status" data-testid="account-deleted">
          {{ t.settings.deleted }}
        </p>
      }

      <form class="card flex flex-col gap-4" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <h2 class="text-xl font-semibold">{{ t.auth.loginTitle }}</h2>

        @if (error()) {
          <p class="alert" role="alert">{{ error() }}</p>
        }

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
            autocomplete="current-password"
            formControlName="password"
            [attr.aria-invalid]="showError('password')"
          />
          @if (showError('password')) {
            <p class="field-error">{{ t.auth.errors.required }}</p>
          }
        </div>

        <button class="btn-primary" type="submit" [disabled]="busy()">
          {{ busy() ? t.common.loading : t.auth.loginButton }}
        </button>
      </form>

      <p class="text-center">
        <a class="link inline-flex min-h-11 items-center" routerLink="/signup">{{
          t.auth.toSignup
        }}</a>
      </p>

      <section class="flex flex-col gap-2" aria-labelledby="demo-title">
        <h2 id="demo-title" class="sr-only">{{ t.auth.demoButton }}</h2>
        <p class="muted text-center text-sm" aria-hidden="true">{{ t.auth.or }}</p>
        @if (demoError()) {
          <p class="alert" role="alert">{{ demoError() }}</p>
        }
        <button
          type="button"
          class="btn-secondary w-full"
          [disabled]="demoBusy()"
          aria-describedby="demo-consent"
          data-testid="demo-start"
          (click)="startDemo()"
        >
          {{ demoBusy() ? t.auth.demoStarting : t.auth.demoButton }}
        </button>
        <p id="demo-consent" class="muted text-xs">
          {{ t.auth.demoConsent }}
          <a class="link" routerLink="/privatliv">{{ t.auth.consentPrivacyLink }}</a>
        </p>
      </section>
    </main>
  `,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** ?slettet=1 after account deletion (F11): shows a Danish confirmation. */
  readonly slettet = input<string | undefined>();

  protected readonly t = da;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly submitted = signal(false);
  protected readonly demoBusy = signal(false);
  protected readonly demoError = signal<string | null>(null);

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  protected showError(name: 'email' | 'password'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  /** F12: a fresh demo user with 14 days of data; "today" is the visitor's local date. */
  protected async startDemo(): Promise<void> {
    this.demoError.set(null);
    this.demoBusy.set(true);
    try {
      await this.auth.startDemo(localDateString());
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.demoError.set(e instanceof Error ? e.message : da.common.genericError);
    } finally {
      this.demoBusy.set(false);
    }
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.error.set(null);
    if (this.form.invalid) return;
    this.busy.set(true);
    try {
      const { email, password } = this.form.getRawValue();
      await this.auth.signIn(email.trim(), password);
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : da.common.genericError);
    } finally {
      this.busy.set(false);
    }
  }
}
