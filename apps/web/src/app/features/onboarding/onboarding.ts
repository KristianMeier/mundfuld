import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  type ActivityFactor,
  type Goal,
  type GoalInputSchema,
  type GoalResultSchema,
  MIN_AGE,
  type Pace,
  type Sex,
} from '@mundfuld/shared';
import { ProfileService, localDateString } from '../../core/api/profile.service';
import { DaNumberPipe, parseDaNumber } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';

const TOTAL_STEPS = 3;

/** Three short screens (SPEC.md F2): about you, activity, goal (+ calculated result). */
@Component({
  selector: 'app-onboarding',
  imports: [FormsModule, DaNumberPipe],
  template: `
    <main class="page">
      <header>
        <p class="muted text-sm" aria-live="polite">{{ t.onboarding.stepOf(step(), total) }}</p>
        <h1 class="text-2xl font-bold tracking-tight">{{ t.onboarding.title }}</h1>
      </header>

      @if (error()) {
        <p class="alert" role="alert">{{ error() }}</p>
      }

      @switch (step()) {
        @case (1) {
          <section class="card flex flex-col gap-4" aria-labelledby="s1">
            <h2 id="s1" class="text-lg font-semibold">{{ t.onboarding.aboutYou }}</h2>
            <fieldset class="flex flex-col gap-2">
              <legend class="label">{{ t.onboarding.sex }}</legend>
              @for (s of sexes; track s) {
                <label class="choice">
                  <input type="radio" name="sex" [value]="s" [(ngModel)]="sex" />
                  {{ t.onboarding.sexOptions[s] }}
                </label>
              }
              @if (sex() === 'other') {
                <p class="muted text-sm">{{ t.onboarding.sexOtherHint }}</p>
              }
              @if (showErrors() && !sex()) {
                <p class="field-error">{{ t.onboarding.errors.choose }}</p>
              }
            </fieldset>

            <div class="grid grid-cols-3 gap-3">
              <div>
                <label class="label" for="birthYear">{{ t.onboarding.birthYear }}</label>
                <input
                  id="birthYear"
                  class="input"
                  inputmode="numeric"
                  autocomplete="bday-year"
                  [(ngModel)]="birthYearText"
                  [attr.aria-invalid]="showErrors() && !birthYearValid()"
                />
              </div>
              <div>
                <label class="label" for="height">{{ t.onboarding.height }}</label>
                <input
                  id="height"
                  class="input"
                  inputmode="decimal"
                  [(ngModel)]="heightText"
                  [attr.aria-invalid]="showErrors() && !heightValid()"
                />
              </div>
              <div>
                <label class="label" for="weight">{{ t.onboarding.weight }}</label>
                <input
                  id="weight"
                  class="input"
                  inputmode="decimal"
                  [(ngModel)]="weightText"
                  [attr.aria-invalid]="showErrors() && !weightValid()"
                />
              </div>
            </div>
            @if (showErrors()) {
              @if (!birthYearValid()) {
                <p class="field-error">{{ t.onboarding.errors.birthYear }}</p>
              }
              @if (!heightValid()) {
                <p class="field-error">{{ t.onboarding.errors.height }}</p>
              }
              @if (!weightValid()) {
                <p class="field-error">{{ t.onboarding.errors.weight }}</p>
              }
            }
          </section>
        }
        @case (2) {
          <section class="card flex flex-col gap-2" aria-labelledby="s2">
            <h2 id="s2" class="label text-lg">{{ t.onboarding.activity }}</h2>
            @for (a of t.onboarding.activityOptions; track a.value) {
              <label class="choice">
                <input
                  type="radio"
                  name="activity"
                  [value]="a.value"
                  [(ngModel)]="activityFactor"
                />
                <span>
                  <span class="block font-semibold">{{ a.label }}</span>
                  <span class="muted block text-sm">{{ a.hint }}</span>
                </span>
              </label>
            }
            @if (showErrors() && !activityFactor()) {
              <p class="field-error">{{ t.onboarding.errors.choose }}</p>
            }
          </section>
        }
        @case (3) {
          <section class="card flex flex-col gap-2" aria-labelledby="s3">
            <h2 id="s3" class="label text-lg">{{ t.onboarding.goal }}</h2>
            @for (g of goals; track g) {
              <label class="choice">
                <input
                  type="radio"
                  name="goal"
                  [value]="g"
                  [ngModel]="goal()"
                  (ngModelChange)="setGoal($event)"
                />
                {{ t.onboarding.goalOptions[g] }}
              </label>
            }
            @if (goal() && goal() !== 'maintain') {
              <h3 class="label mt-3">{{ t.onboarding.pace }}</h3>
              @for (p of t.onboarding.paceOptions; track p.value) {
                <label class="choice">
                  <input
                    type="radio"
                    name="pace"
                    [value]="p.value"
                    [ngModel]="pace()"
                    (ngModelChange)="setPace($event)"
                  />
                  <span>
                    <span class="block font-semibold">{{ p.label }}</span>
                    <span class="muted block text-sm">{{ p.hint }}</span>
                  </span>
                </label>
              }
            }
          </section>

          @if (result(); as r) {
            <section class="card" aria-live="polite" data-testid="result">
              <h2 class="muted text-sm font-semibold">{{ t.onboarding.resultTitle }}</h2>
              <p class="text-4xl font-bold">
                {{ r.kcalTarget | daNumber }}
                <span class="text-lg font-semibold">{{ t.units.kcal }}</span>
              </p>
              <dl class="mt-3 grid grid-cols-3 gap-2 text-sm">
                <div>
                  <dt class="muted">{{ t.today.protein }}</dt>
                  <dd class="font-semibold">{{ r.proteinG | daNumber }} g</dd>
                </div>
                <div>
                  <dt class="muted">{{ t.today.carbs }}</dt>
                  <dd class="font-semibold">{{ r.carbsG | daNumber }} g</dd>
                </div>
                <div>
                  <dt class="muted">{{ t.today.fat }}</dt>
                  <dd class="font-semibold">{{ r.fatG | daNumber }} g</dd>
                </div>
              </dl>
              @if (r.limitedBySafetyFloor) {
                <p class="muted mt-3 text-sm" data-testid="safety-note">
                  {{ t.onboarding.safetyNote }}
                </p>
              }
            </section>
          }
        }
      }

      <div class="mt-auto flex gap-3">
        @if (step() > 1) {
          <button type="button" class="btn-secondary" (click)="back()">{{ t.common.back }}</button>
        }
        @if (step() < total) {
          <button type="button" class="btn-primary" (click)="next()">{{ t.common.next }}</button>
        } @else {
          <button
            type="button"
            class="btn-primary"
            [disabled]="busy() || !result()"
            (click)="save()"
          >
            {{ busy() ? t.common.loading : t.onboarding.save }}
          </button>
        }
      </div>
    </main>
  `,
})
export class Onboarding {
  private readonly profiles = inject(ProfileService);
  private readonly router = inject(Router);

  protected readonly t = da;
  protected readonly total = TOTAL_STEPS;
  protected readonly sexes: Sex[] = ['female', 'male', 'other'];
  protected readonly goals: Goal[] = ['lose', 'maintain', 'gain'];

  protected readonly step = signal(1);
  protected readonly showErrors = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<GoalResultSchema | null>(null);

  protected readonly sex = signal<Sex | null>(null);
  protected readonly birthYearText = signal('');
  protected readonly heightText = signal('');
  protected readonly weightText = signal('');
  protected readonly activityFactor = signal<ActivityFactor | null>(null);
  protected readonly goal = signal<Goal | null>(null);
  protected readonly pace = signal<Pace>(0.25);

  private readonly birthYear = computed(() => parseDaNumber(this.birthYearText()));
  private readonly height = computed(() => parseDaNumber(this.heightText()));
  private readonly weight = computed(() => parseDaNumber(this.weightText()));

  protected readonly birthYearValid = computed(() => {
    const y = this.birthYear();
    return (
      y !== null && Number.isInteger(y) && y >= 1900 && new Date().getFullYear() - y >= MIN_AGE
    );
  });
  protected readonly heightValid = computed(() => inRange(this.height(), 100, 250));
  protected readonly weightValid = computed(() => inRange(this.weight(), 30, 300));

  private stepValid(step: number): boolean {
    if (step === 1)
      return !!this.sex() && this.birthYearValid() && this.heightValid() && this.weightValid();
    if (step === 2) return this.activityFactor() !== null;
    return this.goal() !== null;
  }

  private input(): GoalInputSchema | null {
    const sex = this.sex();
    const activityFactor = this.activityFactor();
    const goal = this.goal();
    const birthYear = this.birthYear();
    const heightCm = this.height();
    const weightKg = this.weight();
    if (
      !sex ||
      !activityFactor ||
      !goal ||
      birthYear === null ||
      heightCm === null ||
      weightKg === null
    ) {
      return null;
    }
    return { sex, birthYear, heightCm, weightKg, activityFactor, goal, paceKgPerWeek: this.pace() };
  }

  protected next(): void {
    if (!this.stepValid(this.step())) {
      this.showErrors.set(true);
      return;
    }
    this.showErrors.set(false);
    this.step.update((s) => Math.min(s + 1, TOTAL_STEPS));
  }

  protected back(): void {
    this.showErrors.set(false);
    this.step.update((s) => Math.max(s - 1, 1));
  }

  protected setGoal(goal: Goal): void {
    this.goal.set(goal);
    void this.recalculate();
  }

  protected setPace(pace: Pace): void {
    this.pace.set(pace);
    void this.recalculate();
  }

  private async recalculate(): Promise<void> {
    const input = this.input();
    if (!input) return;
    this.error.set(null);
    try {
      this.result.set(await this.profiles.calculate(input));
    } catch {
      this.result.set(null);
      this.error.set(da.common.genericError);
    }
  }

  protected async save(): Promise<void> {
    const input = this.input();
    if (!input) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.profiles.save({ ...input, localDate: localDateString() });
      await this.router.navigateByUrl('/');
    } catch {
      this.error.set(da.common.genericError);
    } finally {
      this.busy.set(false);
    }
  }
}

function inRange(n: number | null, min: number, max: number): boolean {
  return n !== null && n >= min && n <= max;
}
