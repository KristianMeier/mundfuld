import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  KCAL_TARGET_MAX,
  KCAL_TARGET_MIN,
  PROTEIN_TARGET_MAX,
  PROTEIN_TARGET_MIN,
} from '@mundfuld/shared';
import { apiErrorMessage } from '../../core/api/diary.service';
import { ProfileService } from '../../core/api/profile.service';
import { parseDaNumber } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';
import { BackButton } from '../../shared/ui/back-button';

type KcalError = 'kcalLow' | 'kcalHigh' | 'kcalInvalid' | null;

/**
 * Optional daily targets. Used as onboarding (`/onboarding`, can be skipped) and to edit
 * targets later (`/goals`). Mundfuld never asks for weight, height or age.
 */
import { Icon } from '../../shared/ui/icon';
@Component({
  selector: 'app-goals',
  imports: [FormsModule, BackButton, Icon],
  template: `
    <main class="page">
      <header>
        <div class="flex items-center gap-3">
          @if (editing()) {
            <app-back-button link="/indstillinger" [label]="t.search.back" />
          }
          <h1 class="title">
            {{ editing() ? t.goals.editTitle : t.goals.title }}
          </h1>
        </div>
        @if (!editing()) {
          <p class="muted mt-2">{{ t.goals.intro }}</p>
        }
      </header>

      <form class="card flex flex-col gap-4" (ngSubmit)="save()" novalidate>
        @if (error()) {
          <p class="alert" role="alert">{{ error() }}</p>
        }
        <div>
          <label class="label" for="kcal">{{ t.goals.kcal }}</label>
          <input
            id="kcal"
            name="kcal"
            class="input"
            inputmode="numeric"
            [(ngModel)]="kcalText"
            [attr.aria-describedby]="
              showErrors() && kcalError() ? 'kcal-hint kcal-error' : 'kcal-hint'
            "
            [attr.aria-invalid]="showErrors() && !!kcalError()"
          />
          <p id="kcal-hint" class="muted mt-1 text-sm">{{ t.goals.kcalHint }}</p>
          @if (showErrors() && kcalError(); as e) {
            <p id="kcal-error" class="field-error">{{ t.goals.errors[e] }}</p>
          }
        </div>
        <div>
          <label class="label" for="protein">{{ t.goals.protein }}</label>
          <input
            id="protein"
            name="protein"
            class="input"
            inputmode="numeric"
            [(ngModel)]="proteinText"
            [attr.aria-describedby]="
              showErrors() && proteinInvalid() ? 'protein-hint protein-error' : 'protein-hint'
            "
            [attr.aria-invalid]="showErrors() && proteinInvalid()"
          />
          <p id="protein-hint" class="muted mt-1 text-sm">{{ t.goals.proteinHint }}</p>
          @if (showErrors() && proteinInvalid()) {
            <p id="protein-error" class="field-error">{{ t.goals.errors.protein }}</p>
          }
        </div>
        <button class="btn-primary" type="submit" [disabled]="busy()">
          <app-icon name="check" />{{ busy() ? t.common.loading : t.goals.save }}
        </button>
        @if (!editing()) {
          <button class="btn-secondary w-full" type="button" [disabled]="busy()" (click)="skip()">
            {{ t.goals.skip }}
          </button>
        }
      </form>
    </main>
  `,
})
export class Goals {
  private readonly profiles = inject(ProfileService);
  private readonly router = inject(Router);

  /** Route data: true on /goals (edit), false on /onboarding. */
  readonly editing = input(false);

  protected readonly t = da;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly showErrors = signal(false);

  protected readonly kcalText = signal(String(this.profiles.profile()?.kcalTarget ?? ''));
  protected readonly proteinText = signal(String(this.profiles.profile()?.proteinGTarget ?? ''));

  private readonly kcal = computed(() => optionalInt(this.kcalText()));
  private readonly protein = computed(() => optionalInt(this.proteinText()));

  protected readonly kcalError = computed<KcalError>(() => {
    const v = this.kcal();
    if (v === undefined) return 'kcalInvalid';
    if (v === null) return null;
    if (v < KCAL_TARGET_MIN) return 'kcalLow';
    if (v > KCAL_TARGET_MAX) return 'kcalHigh';
    return null;
  });

  protected readonly proteinInvalid = computed(() => {
    const v = this.protein();
    return v === undefined || (v !== null && (v < PROTEIN_TARGET_MIN || v > PROTEIN_TARGET_MAX));
  });

  protected async save(): Promise<void> {
    if (this.kcalError() || this.proteinInvalid()) {
      this.showErrors.set(true);
      return;
    }
    await this.submit(this.kcal() ?? null, this.protein() ?? null);
  }

  protected async skip(): Promise<void> {
    await this.submit(null, null);
  }

  private async submit(kcalTarget: number | null, proteinGTarget: number | null): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.profiles.saveGoals({ kcalTarget, proteinGTarget });
      // Editing is opened from Indstillinger (M8); onboarding continues to the diary.
      await this.router.navigateByUrl(this.editing() ? '/indstillinger' : '/');
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}

/** '' -> null (no target), whole number -> number, anything else -> undefined (invalid). */
export function optionalInt(text: string): number | null | undefined {
  const t = text.trim().replace(/\./g, '');
  if (t === '') return null;
  const n = parseDaNumber(t);
  return n !== null && Number.isInteger(n) ? n : undefined;
}
