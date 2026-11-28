import {
  Component,
  type ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  type ActivitiesDay,
  type DiaryDay,
  type DiaryEntry,
  type FoodDetail,
  MEAL_ORDER,
  type Meal,
  hasBetaFeature,
  kcalBudget,
  mealForTime,
} from '@mundfuld/shared';
import { ActivityFileError, ActivityService } from '../../core/api/activity.service';
import { DiaryService, FoodService, apiErrorMessage } from '../../core/api/diary.service';
import { ProfileService } from '../../core/api/profile.service';
import { SavedMealsService } from '../../core/api/saved-meals.service';
import { addDays, formatDayDa, isValidDateString, localDateString } from '../../shared/format/date';
import { DaNumberPipe } from '../../shared/format/number';
import { unitCountText } from '../../shared/format/units';
import { da } from '../../shared/i18n/da';
import { type Amount, AmountPicker } from '../../shared/ui/amount-picker';
import { Icon } from '../../shared/ui/icon';
import { SourceInfo } from '../../shared/ui/source-info';
import { OfflineQueue } from './offline-queue';
import { WhatsMissing } from './whats-missing';
import { ShareMealDialog } from '../household/share-meal-dialog';
import { SharedMeals } from '../household/shared-meals';

/** The diary (SPEC.md F3): one day, four meals, totals against optional targets. */
@Component({
  selector: 'app-diary',
  imports: [
    FormsModule,
    RouterLink,
    DaNumberPipe,
    AmountPicker,
    Icon,
    SourceInfo,
    WhatsMissing,
    OfflineQueue,
    SharedMeals,
    ShareMealDialog,
  ],
  template: `
    <main class="page-wide">
      <div class="lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start lg:gap-10">
        <div class="flex flex-col gap-5 lg:sticky lg:top-24">
          <header class="flex items-center gap-2">
            <div class="min-w-0 flex-1">
              <h1 class="title" data-testid="day-title">{{ title() }}</h1>
              <p class="muted text-[15px] font-medium">
                {{ subtitle() }}
                @if (date() !== today()) {
                  ·
                  <button type="button" class="link" (click)="goTo(today())">
                    {{ t.diary.backToToday }}
                  </button>
                }
              </p>
            </div>
            <button
              type="button"
              class="icon-btn"
              (click)="go(-1)"
              [attr.aria-label]="t.diary.prevDay"
            >
              <app-icon name="chevronLeft" />
            </button>
            <button
              type="button"
              class="icon-btn"
              (click)="go(1)"
              [attr.aria-label]="t.diary.nextDay"
            >
              <app-icon name="chevronRight" />
            </button>
          </header>

          <p class="sr-only" aria-live="polite">{{ status() }}</p>
          @if (error()) {
            <p class="alert" role="alert">{{ error() }}</p>
          }
          @if (notice()) {
            <p class="notice" data-testid="notice">{{ notice() }}</p>
          }

          @if (day(); as d) {
            <section
              class="rounded-[28px] bg-[var(--color-plate)] p-5 text-[var(--color-plate-ink)]"
              data-testid="summary"
              [attr.aria-label]="t.diary.summaryLabel"
            >
              @let budget = budgetOf(d);
              @if (budget !== null && d.targets.kcal !== null) {
                @let left = budget - d.totals.kcal;
                <div class="flex items-center gap-5">
                  <div class="relative size-[136px] shrink-0">
                    <svg viewBox="0 0 132 132" class="size-full -rotate-90" aria-hidden="true">
                      <circle
                        cx="66"
                        cy="66"
                        r="57"
                        fill="none"
                        stroke="currentColor"
                        stroke-opacity="0.14"
                        stroke-width="11"
                      />
                      <circle
                        cx="66"
                        cy="66"
                        r="57"
                        fill="none"
                        stroke="var(--color-plate-ring)"
                        stroke-width="11"
                        stroke-linecap="round"
                        [attr.stroke-dasharray]="ring.circumference"
                        [attr.stroke-dashoffset]="ringOffset(d.totals.kcal, budget)"
                        class="transition-[stroke-dashoffset] duration-700 ease-out"
                      />
                    </svg>
                    <p
                      class="absolute inset-0 flex flex-col items-center justify-center text-center"
                      data-testid="kcal-big"
                    >
                      <span class="num text-[30px] leading-8 font-extrabold tracking-[-0.02em]">{{
                        (left >= 0 ? left : -left) | daNumber
                      }}</span>
                      <span
                        class="max-w-[100px] text-[12px] leading-4 font-semibold text-[var(--color-plate-muted)]"
                      >
                        {{ left >= 0 ? t.diary.left : t.diary.over }}</span
                      >
                    </p>
                  </div>
                  <dl class="num flex min-w-0 flex-1 flex-col gap-3">
                    <div>
                      <dt class="text-[13px] font-semibold text-[var(--color-plate-muted)]">
                        {{ t.diary.eatenLabel }}
                      </dt>
                      <dd class="text-lg leading-6 font-bold">
                        {{ d.totals.kcal | daNumber }} kcal
                      </dd>
                    </div>
                    <div>
                      <dt class="text-[13px] font-semibold text-[var(--color-plate-muted)]">
                        {{ t.diary.goalLabel }}
                      </dt>
                      <dd class="text-lg leading-6 font-bold" data-testid="goal-kcal">
                        @if (burned() > 0) {
                          {{ t.activity.goalPlusBurned(fmt(d.targets.kcal), fmt(burned())) }}
                        } @else {
                          {{ d.targets.kcal | daNumber }} kcal
                        }
                      </dd>
                    </div>
                  </dl>
                </div>
              } @else {
                <p data-testid="kcal-big">
                  <span class="num text-[40px] leading-[44px] font-extrabold tracking-[-0.02em]">{{
                    d.totals.kcal | daNumber
                  }}</span>&nbsp;<span class="ml-1 font-semibold text-[var(--color-plate-muted)]">{{
                    t.diary.eaten
                  }}</span>
                </p>
                @if (burned() > 0) {
                  <p
                    class="num text-sm font-semibold text-[var(--color-plate-muted)]"
                    data-testid="burned"
                  >
                    {{ burned() | daNumber }} kcal {{ t.activity.burned }}
                  </p>
                }
                <a
                  routerLink="/goals"
                  class="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--color-plate-ring)]"
                >
                  <app-icon name="target" [size]="16" />{{ t.diary.setGoal }}
                </a>
              }

              <div
                class="mt-5 flex h-2 gap-0.5 overflow-hidden rounded-full bg-white/10"
                aria-hidden="true"
              >
                @for (m of macroSplit(d); track m.key) {
                  <div class="h-full" [style.width.%]="m.pct" [style.background]="m.colour"></div>
                }
              </div>
              <dl class="num mt-3 grid grid-cols-3 gap-2 text-sm">
                @for (m of macroSplit(d); track m.key) {
                  <div class="min-w-0">
                    <dt
                      class="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--color-plate-muted)]"
                    >
                      <span
                        class="size-2 shrink-0 rounded-full"
                        [style.background]="m.colour"
                      ></span
                      >{{ m.label }}
                    </dt>
                    <dd class="mt-0.5 font-bold">
                      {{ m.grams | daNumber: 1
                      }}{{ m.target !== null ? ' / ' + fmt(m.target) : '' }} g
                    </dd>
                  </div>
                }
              </dl>
            </section>
          } @else if (!error()) {
            <div
              class="h-[252px] animate-pulse rounded-[28px] bg-[var(--color-surface-sunken)]"
              role="status"
              aria-busy="true"
              [attr.aria-label]="t.common.loading"
            ></div>
          }

          <div class="grid grid-cols-[1fr_auto_auto] gap-2">
            <a
              class="btn-primary"
              routerLink="/log"
              [queryParams]="{ dato: date(), maaltid: defaultMeal() }"
              ><app-icon name="mic" />{{ t.diary.logFood }}</a
            >
            <a
              class="btn-secondary px-4"
              routerLink="/barcode"
              [queryParams]="{ dato: date(), maaltid: defaultMeal() }"
              [attr.aria-label]="t.diary.barcodeLabel"
              [attr.title]="t.diary.barcodeLabel"
              data-testid="barcode-link"
              ><app-icon name="barcode"
            /></a>
            <a
              class="btn-secondary px-4"
              routerLink="/search"
              [queryParams]="{ dato: date(), maaltid: defaultMeal() }"
              [attr.aria-label]="t.diary.searchLabel"
              [attr.title]="t.diary.searchLabel"
              data-testid="search-link"
              ><app-icon name="search"
            /></a>
          </div>
        </div>

        <div class="mt-8 flex flex-col gap-7 lg:mt-0">
          @if (offlineOn()) {
            <app-offline-queue />
          }
          @if (day(); as d) {
            @if (d.totals.kcal === 0 && isEmpty(d)) {
              <div class="flex flex-col items-center gap-3 px-6 pt-2 text-center">
                <span class="icon-well size-12 rounded-2xl"
                  ><app-icon name="utensils" [size]="22"
                /></span>
                <p class="muted max-w-[32ch]">{{ t.diary.emptyDay }}</p>
              </div>
            }

            @if (householdOn()) {
              <app-shared-meals (saved)="onSharedSaved($event)" />
            }

            @if (whatsMissingOn() && d.targets.protein !== null) {
              <app-whats-missing [date]="date()" [day]="d" (added)="refresh(date())" />
            }

            @if (garminOn()) {
              <section aria-labelledby="activity-h" data-testid="activity">
                <header class="mb-2 flex items-baseline justify-between px-1">
                  <h2 id="activity-h" class="heading">{{ t.activity.title }}</h2>
                  @if (burned() > 0) {
                    <span class="muted num text-[15px] font-semibold"
                      >{{ burned() | daNumber }} kcal {{ t.activity.burned }}</span
                    >
                  }
                </header>
                <div
                  class="overflow-hidden rounded-[20px] border border-[var(--color-line)] bg-[var(--color-surface-raised)]"
                >
                  @if (activityList().length > 0) {
                    <ul>
                      @for (a of activityList(); track a.id) {
                        <li
                          class="flex min-h-14 items-center gap-3 border-[var(--color-line)] py-2 pr-2 pl-4 [&+&]:border-t"
                          data-testid="activity-row"
                        >
                          <span class="min-w-0 flex-1">
                            <span class="block font-medium">{{
                              t.activity.sportName(a.sport)
                            }}</span>
                            <span class="muted num block text-sm"
                              >{{ t.activity.duration(a.durationS)
                              }}{{ a.source === 'demo' ? ' · ' + t.activity.demo : '' }}</span
                            >
                          </span>
                          <span class="num shrink-0 font-semibold">
                            @if (a.kcal !== null) {
                              {{ a.kcal | daNumber }}
                              <span class="muted text-sm font-medium">kcal</span>
                            } @else {
                              <span class="muted text-sm font-medium">{{ t.activity.noKcal }}</span>
                            }
                          </span>
                          <button
                            type="button"
                            class="icon-btn size-11"
                            [attr.aria-label]="
                              t.activity.removeLabel(t.activity.sportName(a.sport))
                            "
                            [disabled]="busy()"
                            (click)="removeActivity(a.id)"
                          >
                            <app-icon name="trash" [size]="18" />
                          </button>
                        </li>
                      }
                    </ul>
                  }
                  <div
                    class="flex items-center border-[var(--color-line)] px-2 py-1"
                    [class.border-t]="activityList().length > 0"
                  >
                    <label class="btn-quiet cursor-pointer text-[15px]" data-testid="fit-upload">
                      <app-icon name="upload" [size]="18" />{{
                        readingFile() ? t.activity.reading : t.activity.upload
                      }}
                      <input
                        type="file"
                        accept=".fit,.zip"
                        class="sr-only"
                        [disabled]="readingFile()"
                        (change)="uploadActivityFile($event)"
                        data-testid="fit-input"
                      />
                    </label>
                  </div>
                </div>
                <p class="muted mt-2 px-1 text-[13px] leading-[19px]">
                  {{ activityList().length > 0 ? t.activity.kcalNote : t.activity.uploadHint }}
                </p>
              </section>
            }

            @for (meal of meals; track meal) {
              @let m = d.meals[meal];
              <section [attr.aria-labelledby]="'meal-' + meal" [attr.data-testid]="'meal-' + meal">
                <header class="mb-2 flex items-baseline justify-between px-1">
                  <h2 [id]="'meal-' + meal" class="heading">{{ t.diary.meals[meal] }}</h2>
                  <span class="muted num text-[15px] font-semibold"
                    >{{ m.totals.kcal | daNumber }} kcal</span
                  >
                </header>
                <div
                  class="overflow-hidden rounded-[20px] border border-[var(--color-line)] bg-[var(--color-surface-raised)]"
                >
                  <ul>
                    @for (e of m.entries; track e.id) {
                      <li class="border-[var(--color-line)] [&+&]:border-t">
                        <button
                          type="button"
                          class="flex min-h-14 w-full items-center justify-between gap-4 px-4 py-3 text-left transition hover:bg-[var(--color-surface-sunken)]"
                          (click)="openEdit(e)"
                        >
                          <span class="min-w-0">
                            <span class="line-clamp-2 block font-medium">{{ e.foodName }}</span>
                            <span class="muted num block text-sm">{{ amountText(e) }}</span>
                          </span>
                          <span class="num shrink-0 font-semibold"
                            >{{ e.nutrition.kcal | daNumber }}
                            <span class="muted text-sm font-medium">kcal</span></span
                          >
                        </button>
                      </li>
                    } @empty {
                      <li class="muted px-4 pt-3.5 text-[15px]">{{ t.diary.emptyMeal }}</li>
                    }
                  </ul>
                  <div
                    class="flex flex-wrap items-center gap-x-1 border-[var(--color-line)] px-2 py-1"
                    [class.border-t]="m.entries.length > 0"
                  >
                    <a
                      class="btn-quiet text-[15px]"
                      routerLink="/search"
                      [queryParams]="{ dato: date(), maaltid: meal }"
                      [attr.aria-label]="t.diary.addTo(t.diary.meals[meal])"
                      ><app-icon name="plus" [size]="18" />{{ t.diary.add }}</a
                    >
                    <span class="flex-1"></span>
                    @if (m.entries.length === 0) {
                      <button
                        type="button"
                        class="btn-quiet text-[15px] font-medium"
                        (click)="copy(addDaysTo(-1), date(), meal)"
                      >
                        <app-icon name="copy" [size]="16" />{{ t.diary.copyFromYesterday }}
                      </button>
                    } @else {
                      @if (date() !== today()) {
                        <button
                          type="button"
                          class="btn-quiet text-[15px] font-medium"
                          (click)="copy(date(), today(), meal)"
                        >
                          {{ t.diary.copyToToday }}
                        </button>
                      }
                      <button
                        type="button"
                        class="btn-quiet text-[15px] font-medium"
                        [attr.aria-label]="t.savedMeals.saveAsLabel(t.diary.meals[meal])"
                        (click)="openSaveMeal(meal)"
                        [attr.data-testid]="'save-meal-' + meal"
                      >
                        <app-icon name="bookmark" [size]="16" />{{ t.savedMeals.saveAs }}
                      </button>
                      @if (householdOn()) {
                        <button
                          type="button"
                          class="btn-quiet text-[15px] font-medium"
                          [attr.aria-label]="t.household.shareMealLabel(t.diary.meals[meal])"
                          (click)="openShare(meal)"
                          [attr.data-testid]="'share-meal-' + meal"
                        >
                          <app-icon name="users" [size]="16" />{{ t.household.shareMeal }}
                        </button>
                      }
                    }
                  </div>
                </div>
              </section>
            }
          } @else if (!error()) {
            @for (i of [1, 2, 3]; track i) {
              <div class="h-32 animate-pulse rounded-[20px] bg-[var(--color-surface-sunken)]"></div>
            }
          } @else {
            <button type="button" class="btn-secondary" (click)="load(date())">
              <app-icon name="refresh" />{{ t.common.retry }}
            </button>
          }
        </div>
      </div>
    </main>

    @if (householdOn()) {
      <app-share-meal-dialog (shared)="onShared($event)" />
    }

    <dialog
      #saveMealDialog
      class="m-auto w-[min(460px,calc(100vw-2rem))] rounded-[24px] max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)] border border-[var(--color-line)] bg-[var(--color-surface-raised)] p-0 text-[var(--color-ink)]"
      aria-labelledby="save-meal-title"
      (close)="savingMeal.set(null)"
    >
      @if (savingMeal(); as meal) {
        <form class="flex flex-col gap-4 p-6" (submit)="$event.preventDefault(); saveMeal(meal)">
          <h2 id="save-meal-title" class="heading">
            {{ t.savedMeals.dialogTitle }}
          </h2>
          <p class="muted text-sm">{{ t.savedMeals.dialogText }}</p>
          <div>
            <label class="label" for="saved-meal-name">{{ t.savedMeals.nameLabel }}</label>
            <input
              id="saved-meal-name"
              name="name"
              class="input"
              maxlength="60"
              autocomplete="off"
              [placeholder]="t.savedMeals.namePlaceholder"
              [value]="mealName()"
              (input)="mealName.set(inputValue($event))"
              [attr.aria-invalid]="mealNameError() ? true : null"
              [attr.aria-describedby]="mealNameError() ? 'saved-meal-error' : null"
            />
            @if (mealNameError()) {
              <p id="saved-meal-error" class="field-error">{{ mealNameError() }}</p>
            }
          </div>
          <div class="flex gap-3">
            <button type="button" class="btn-secondary ml-auto" (click)="closeSaveMeal()">
              {{ t.savedMeals.cancel }}
            </button>
            <button type="submit" class="btn-primary w-auto px-6" [disabled]="busy()">
              {{ busy() ? t.common.loading : t.savedMeals.save }}
            </button>
          </div>
        </form>
      }
    </dialog>

    <dialog
      #editDialog
      class="m-auto w-[min(460px,calc(100vw-2rem))] rounded-[24px] max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)] border border-[var(--color-line)] bg-[var(--color-surface-raised)] p-0 text-[var(--color-ink)]"
      aria-labelledby="edit-title"
      (close)="editing.set(null)"
    >
      @if (editing(); as e) {
        <form
          class="flex flex-col gap-4 p-6"
          method="dialog"
          (submit)="$event.preventDefault(); saveEdit()"
        >
          <div class="flex flex-wrap items-center justify-between gap-x-2">
            <h2 id="edit-title" class="heading min-w-0 flex-1">{{ e.foodName }}</h2>
            @if (sourcesOn()) {
              <app-source-info [foodId]="e.foodId" [name]="e.foodName" />
            }
          </div>
          @if (editFood(); as f) {
            <app-amount-picker
              [per100g]="f.per100g"
              [portionUnits]="f.portionUnits"
              [initial]="{ grams: e.grams, unit: e.unit, unitCount: e.unitCount }"
              (amountChange)="editAmount.set($event)"
            />
          } @else {
            <div class="h-24 animate-pulse rounded-xl bg-[var(--color-line)]/40"></div>
          }
          <div>
            <label class="label" for="edit-meal">{{ t.diary.edit.meal }}</label>
            <select id="edit-meal" name="meal" class="input" [(ngModel)]="editMeal">
              @for (meal of meals; track meal) {
                <option [value]="meal">{{ t.diary.meals[meal] }}</option>
              }
            </select>
          </div>
          <div class="flex gap-3">
            <button
              type="button"
              class="btn-danger px-4"
              (click)="deleteEntry(e)"
              [attr.aria-label]="t.diary.edit.delete"
            >
              <app-icon name="trash" [size]="18" />
            </button>
            <button type="button" class="btn-secondary ml-auto" (click)="closeEdit()">
              {{ t.diary.edit.cancel }}
            </button>
            <button
              type="submit"
              class="btn-primary w-auto px-6"
              [disabled]="!editAmount() || busy()"
            >
              {{ t.diary.edit.save }}
            </button>
          </div>
        </form>
      }
    </dialog>
  `,
})
export class Diary {
  private readonly diary = inject(DiaryService);
  private readonly foods = inject(FoodService);
  private readonly router = inject(Router);

  /** Query param ?dato=YYYY-MM-DD (bound by the router). Defaults to today. */
  readonly dato = input<string | undefined>();

  protected readonly t = da;
  protected readonly meals = MEAL_ORDER;
  protected readonly today = signal(localDateString());
  protected readonly date = computed(() => {
    const d = this.dato();
    return isValidDateString(d) ? d : this.today();
  });
  protected readonly day = signal<DiaryDay | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly status = signal('');
  protected readonly busy = signal(false);
  /** Visible confirmation (e.g. after "Gem som måltid"). */
  protected readonly notice = signal<string | null>(null);

  protected readonly editing = signal<DiaryEntry | null>(null);
  protected readonly editFood = signal<FoodDetail | null>(null);
  protected readonly editAmount = signal<Amount | null>(null);
  protected editMeal: Meal = 'breakfast';
  private readonly editDialog = viewChild.required<ElementRef<HTMLDialogElement>>('editDialog');

  protected readonly savingMeal = signal<Meal | null>(null);
  protected readonly mealNameError = signal<string | null>(null);
  protected readonly mealName = signal('');
  private readonly savedMeals = inject(SavedMealsService);
  private readonly saveMealDialog =
    viewChild.required<ElementRef<HTMLDialogElement>>('saveMealDialog');

  protected readonly title = computed(() => {
    const d = this.date();
    if (d === this.today()) return da.diary.today;
    if (d === addDays(this.today(), -1)) return da.diary.yesterday;
    if (d === addDays(this.today(), 1)) return da.diary.tomorrow;
    return capitalize(formatDayDa(d));
  });

  /** Full date under the title ("fredag 27. november"). */
  protected readonly subtitle = computed(() => formatDayDa(this.date()));

  protected readonly ring = { circumference: 2 * Math.PI * 57 };

  protected readonly defaultMeal = computed<Meal>(() =>
    this.date() === this.today() ? mealForTime(new Date()) : 'dinner',
  );

  private readonly profiles = inject(ProfileService);
  private readonly activityApi = inject(ActivityService);
  /** Beta "garmin": the activity section and target + burned only appear when it is on. */
  protected readonly garminOn = computed(() => hasBetaFeature(this.profiles.profile(), 'garmin'));
  /** Beta "whatsMissing": protein suggestions under the plate. */
  protected readonly whatsMissingOn = computed(() =>
    hasBetaFeature(this.profiles.profile(), 'whatsMissing'),
  );
  /** Beta "offline": logs made without net, waiting to be sent or reviewed. */
  protected readonly offlineOn = computed(() => hasBetaFeature(this.profiles.profile(), 'offline'));
  /** Beta "household": suggestions from the household and "Del" under each meal. */
  protected readonly householdOn = computed(() =>
    hasBetaFeature(this.profiles.profile(), 'household'),
  );
  /** Beta "sources": ⓘ in the entry dialog. */
  protected readonly sourcesOn = computed(() => hasBetaFeature(this.profiles.profile(), 'sources'));
  protected readonly activities = signal<ActivitiesDay | null>(null);
  protected readonly activityList = computed(() => this.activities()?.activities ?? []);
  protected readonly burned = computed(() =>
    this.garminOn() ? (this.activities()?.burnedKcal ?? 0) : 0,
  );
  protected readonly readingFile = signal(false);

  constructor() {
    effect(() => {
      void this.load(this.date());
    });
    effect(() => {
      const date = this.date();
      if (this.garminOn()) void this.loadActivities(date);
      else this.activities.set(null);
    });
    // The profile holds the beta switches; a failure here only hides beta features.
    void this.profiles.load().catch(() => undefined);
  }

  /** The day's kcal budget: the user's target plus what the activities burned (if any). */
  protected budgetOf(d: DiaryDay): number | null {
    return kcalBudget(d.targets.kcal, this.burned());
  }

  protected async loadActivities(date: string): Promise<void> {
    try {
      const res = await this.activityApi.day(date);
      if (date === this.date()) this.activities.set(res);
    } catch {
      // Activities are a beta extra: the diary still works without them.
      if (date === this.date()) this.activities.set(null);
    }
  }

  /** "Tilføj fra .FIT-fil": parse on the device, send only the summary, show where it landed. */
  protected async uploadActivityFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // the same file can be picked again
    if (!file) return;
    this.readingFile.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      const parsed = await this.activityApi.readFile(file);
      const res = await this.activityApi.add(parsed);
      const dates = [...new Set(res.added.map((a) => a.date))];
      let message: string;
      if (res.added.length === 0) message = da.activity.duplicates(res.duplicates);
      else if (dates.length === 1 && dates[0] === this.date()) {
        message = da.activity.added(res.added.length);
      } else {
        message = da.activity.addedOn(
          res.added.length,
          dates.map((d) => formatDayDa(d)).join(', '),
        );
      }
      if (res.added.length > 0 && res.duplicates > 0) {
        message += ` ${da.activity.duplicates(res.duplicates)}`;
      }
      this.notice.set(message);
      this.status.set(message);
      await this.loadActivities(this.date());
    } catch (err) {
      this.error.set(err instanceof ActivityFileError ? err.message : apiErrorMessage(err));
    } finally {
      this.readingFile.set(false);
    }
  }

  protected async removeActivity(id: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.activityApi.remove(id);
      this.status.set(da.activity.removed);
      await this.loadActivities(this.date());
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** Reloads the day without the loading state (keeps open panels such as "Hvad mangler jeg i dag?"). */
  protected async refresh(date: string): Promise<void> {
    try {
      const day = await this.diary.day(date);
      if (date === this.date()) this.day.set(day);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }

  protected async load(date: string): Promise<void> {
    this.error.set(null);
    this.notice.set(null);
    this.day.set(null);
    try {
      const day = await this.diary.day(date);
      if (date === this.date()) this.day.set(day);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }

  protected fmt(n: number): string {
    return new Intl.NumberFormat('da-DK').format(n);
  }

  protected pct(value: number, target: number): number {
    return target > 0 ? Math.min(100, (value / target) * 100) : 0;
  }

  /** Stroke offset for the calorie ring: the ring closes at the goal and stays closed above it. */
  protected ringOffset(kcal: number, target: number): number {
    return this.ring.circumference * (1 - ringFraction(kcal, target));
  }

  protected macroSplit(d: DiaryDay) {
    return macroSplit(d.totals, d.targets.protein);
  }

  protected isEmpty(d: DiaryDay): boolean {
    return MEAL_ORDER.every((m) => d.meals[m].entries.length === 0);
  }

  protected addDaysTo(n: number): string {
    return addDays(this.date(), n);
  }

  protected amountText(e: DiaryEntry): string {
    const g = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 1 }).format(e.grams);
    if (e.unit && e.unitCount) {
      return `${unitCountText(e.unitCount, e.unit, e.category)} · ${g} g`;
    }
    return `${g} g`;
  }

  protected go(days: number): void {
    this.goTo(addDays(this.date(), days));
  }

  protected goTo(date: string): void {
    void this.router.navigate([], {
      queryParams: { dato: date === this.today() ? null : date },
      queryParamsHandling: 'merge',
    });
  }

  protected async copy(fromDate: string, toDate: string, meal: Meal): Promise<void> {
    this.error.set(null);
    try {
      const copied = await this.diary.copy({ fromDate, toDate, meal });
      this.status.set(copied.length ? da.diary.copied : da.diary.nothingToCopy);
      if (!copied.length) this.error.set(da.diary.nothingToCopy);
      if (toDate === this.date()) await this.load(this.date());
      else if (copied.length) this.goTo(toDate);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }

  protected async openEdit(e: DiaryEntry): Promise<void> {
    this.editing.set(e);
    this.editMeal = e.meal;
    this.editFood.set(null);
    this.editAmount.set(null);
    this.editDialog().nativeElement.showModal();
    try {
      this.editFood.set(await this.foods.detail(e.foodId));
    } catch (err) {
      this.closeEdit();
      this.error.set(apiErrorMessage(err));
    }
  }

  private readonly shareDialog = viewChild(ShareMealDialog);

  protected openShare(meal: Meal): void {
    void this.shareDialog()?.open(this.date(), meal);
  }

  /** "Del" sent the meal as a suggestion to the chosen members. */
  protected onShared(message: string): void {
    this.status.set(message);
    this.notice.set(message);
  }

  /** A household suggestion was saved into this user's own diary. */
  protected onSharedSaved(message: string): void {
    this.notice.set(message);
    void this.refresh(this.date());
  }

  protected openSaveMeal(meal: Meal): void {
    this.savingMeal.set(meal);
    this.mealName.set('');
    this.mealNameError.set(null);
    const dialog = this.saveMealDialog().nativeElement;
    dialog.showModal();
    // The form renders after the signal change; move focus to the name field once it exists.
    setTimeout(() => dialog.querySelector<HTMLInputElement>('#saved-meal-name')?.focus());
  }

  protected inputValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected closeSaveMeal(): void {
    this.saveMealDialog().nativeElement.close();
  }

  /** "Gem som måltid": the server copies this meal's foods and amounts under the name. */
  protected async saveMeal(meal: Meal): Promise<void> {
    const name = this.mealName().trim();
    if (!name || name.length > 60) {
      this.mealNameError.set(da.savedMeals.nameRequired);
      return;
    }
    this.busy.set(true);
    this.mealNameError.set(null);
    try {
      const saved = await this.savedMeals.saveFromDiary(name, this.date(), meal);
      this.closeSaveMeal();
      this.status.set(da.savedMeals.saved(saved.name));
      this.notice.set(da.savedMeals.saved(saved.name));
    } catch (err) {
      this.mealNameError.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected closeEdit(): void {
    this.editDialog().nativeElement.close();
  }

  protected async saveEdit(): Promise<void> {
    const e = this.editing();
    const amount = this.editAmount();
    if (!e || !amount) return;
    this.busy.set(true);
    try {
      await this.diary.patch(e.id, { ...amount, meal: this.editMeal });
      this.closeEdit();
      this.status.set(da.goals.saved);
      await this.load(this.date());
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async deleteEntry(e: DiaryEntry): Promise<void> {
    this.busy.set(true);
    try {
      await this.diary.remove(e.id);
      this.closeEdit();
      this.status.set(da.diary.edit.deleted);
      await this.load(this.date());
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}

/** How much of the calorie ring is filled (0–1). Never more than full: no "over" colour. */
export function ringFraction(kcal: number, target: number): number {
  if (!(target > 0) || !(kcal > 0)) return 0;
  return Math.min(1, kcal / target);
}

/** Protein, carbs and fat with each one's share of the macro energy (4/4/9 kcal per gram). */
export function macroSplit(
  totals: { protein: number; carbs: number; fat: number },
  proteinTarget: number | null,
) {
  const energy = { protein: totals.protein * 4, carbs: totals.carbs * 4, fat: totals.fat * 9 };
  const sum = energy.protein + energy.carbs + energy.fat;
  const pct = (e: number) => (sum > 0 ? (e / sum) * 100 : 0);
  return [
    {
      key: 'protein',
      label: da.diary.protein,
      grams: totals.protein,
      target: proteinTarget,
      pct: pct(energy.protein),
      colour: 'var(--color-protein-on-plate)',
    },
    {
      key: 'carbs',
      label: da.diary.carbs,
      grams: totals.carbs,
      target: null,
      pct: pct(energy.carbs),
      colour: 'var(--color-carbs-on-plate)',
    },
    {
      key: 'fat',
      label: da.diary.fat,
      grams: totals.fat,
      target: null,
      pct: pct(energy.fat),
      colour: 'var(--color-fat-on-plate)',
    },
  ] as const;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
