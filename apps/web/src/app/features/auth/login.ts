import {
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { isDemoLogin } from '@mundfuld/shared';
import { AuthService, socialErrorMessage } from '../../core/auth/auth.service';
import { localDateString } from '../../shared/format/date';
import { da } from '../../shared/i18n/da';
import { Icon } from '../../shared/ui/icon';
import { AuthShell } from './auth-shell';
import { SocialButtons } from './social-buttons';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, AuthShell, Icon, SocialButtons],
  template: `
    <app-auth-shell>
      @if (slettet() === '1') {
        <p class="notice" role="status" data-testid="account-deleted">
          {{ t.settings.deleted }}
        </p>
      }

      @if (socialError(); as message) {
        <p class="alert" role="alert" data-testid="social-error">{{ message }}</p>
      }

      <app-social-buttons />

      <form class="card flex flex-col gap-4" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <h2 class="heading text-xl">{{ t.auth.loginTitle }}</h2>

        @if (formError()) {
          <p class="alert" role="alert">{{ formError() }}</p>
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

        @if (demoConfirm()) {
          <div
            class="flex flex-col gap-3 rounded-xl border border-[var(--color-line)] p-4"
            role="group"
            aria-labelledby="demo-confirm-title"
            aria-describedby="demo-confirm-text"
            data-testid="demo-confirm"
          >
            <h3 id="demo-confirm-title" class="heading text-base">
              {{ t.auth.demoConfirmTitle }}
            </h3>
            <p id="demo-confirm-text" class="text-[13px] leading-[18px]">
              {{ t.auth.demoConsent }}
              <a class="link" routerLink="/privatliv">{{ t.auth.consentPrivacyLink }}</a>
            </p>
            <div class="flex flex-wrap gap-2">
              <button
                #demoConfirmStart
                type="button"
                class="btn-primary"
                [disabled]="busy()"
                data-testid="demo-confirm-start"
                (click)="confirmDemoLogin()"
              >
                {{ busy() ? t.auth.demoStarting : t.auth.demoConfirmStart }}
              </button>
              <button
                type="button"
                class="btn-secondary"
                [disabled]="busy()"
                data-testid="demo-confirm-cancel"
                (click)="demoConfirm.set(false)"
              >
                {{ t.auth.demoConfirmCancel }}
              </button>
            </div>
          </div>
        } @else {
          <button class="btn-primary" type="submit" [disabled]="busy()">
            {{ busy() ? t.common.loading : t.auth.loginButton }}
          </button>
        }
      </form>

      <p class="-my-2 text-center">
        <a class="link inline-flex min-h-11 items-center" routerLink="/signup">{{
          t.auth.toSignup
        }}</a>
      </p>

      <section class="flex flex-col gap-2" aria-labelledby="demo-title">
        <h2 id="demo-title" class="sr-only">{{ t.auth.demoButton }}</h2>
        <p
          class="muted flex items-center gap-3 text-sm before:h-px before:flex-1 before:bg-[var(--color-line)] after:h-px after:flex-1 after:bg-[var(--color-line)]"
          aria-hidden="true"
        >
          {{ t.auth.or }}
        </p>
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
          <app-icon name="flash" [size]="18" />{{
            demoBusy() ? t.auth.demoStarting : t.auth.demoButton
          }}
        </button>
        <p id="demo-consent" class="muted text-[13px] leading-[18px]">
          {{ t.auth.demoConsent }}
          <a class="link" routerLink="/privatliv">{{ t.auth.consentPrivacyLink }}</a>
        </p>
      </section>

      <footer class="flex flex-wrap justify-center gap-x-5 text-sm" data-testid="login-footer">
        <a class="link inline-flex min-h-11 items-center" routerLink="/saadan-virker-det">{{
          t.howItWorks.title
        }}</a>
        <a class="link inline-flex min-h-11 items-center" routerLink="/privatliv">{{
          t.privacy.title
        }}</a>
      </footer>
    </app-auth-shell>
  `,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** ?slettet=1 after account deletion (F11): shows a Danish confirmation. */
  readonly slettet = input<string | undefined>();
  /** ?error=<code> when a Google/Apple login failed (Better Auth's errorCallbackURL). */
  readonly error = input<string | undefined>();
  protected readonly socialError = computed(() => socialErrorMessage(this.error()));

  protected readonly t = da;
  protected readonly busy = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly submitted = signal(false);
  protected readonly demoBusy = signal(false);
  protected readonly demoError = signal<string | null>(null);
  /** demo / demo was submitted: the consent text is shown and must be confirmed first. */
  protected readonly demoConfirm = signal(false);
  private readonly demoConfirmStart = viewChild<ElementRef<HTMLButtonElement>>('demoConfirmStart');
  private readonly injector = inject(Injector);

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

  /** The confirm step after demo / demo: starts the demo like the demo button. */
  protected async confirmDemoLogin(): Promise<void> {
    this.formError.set(null);
    this.busy.set(true);
    try {
      await this.auth.startDemo(localDateString());
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.formError.set(e instanceof Error ? e.message : da.common.genericError);
    } finally {
      this.busy.set(false);
    }
  }

  protected async submit(): Promise<void> {
    this.formError.set(null);
    const raw = this.form.getRawValue();
    // demo / demo: a fresh demo user instead of a real account – but only after the same
    // consent text as the demo button has been shown and confirmed (confirmDemoLogin).
    if (isDemoLogin(raw.email, raw.password)) {
      this.demoConfirm.set(true);
      afterNextRender(() => this.demoConfirmStart()?.nativeElement.focus(), {
        injector: this.injector,
      });
      return;
    }
    this.demoConfirm.set(false);
    this.submitted.set(true);
    if (this.form.invalid) return;
    this.busy.set(true);
    try {
      const { email, password } = this.form.getRawValue();
      await this.auth.signIn(email.trim(), password);
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.formError.set(e instanceof Error ? e.message : da.common.genericError);
    } finally {
      this.busy.set(false);
    }
  }
}
