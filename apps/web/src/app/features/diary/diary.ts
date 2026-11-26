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
  type DiaryDay,
  type DiaryEntry,
  type FoodDetail,
  MEAL_ORDER,
  type Meal,
  mealForTime,
} from '@mundfuld/shared';
import { DiaryService, FoodService, apiErrorMessage } from '../../core/api/diary.service';
import { SavedMealsService } from '../../core/api/saved-meals.service';
import { addDays, formatDayDa, isValidDateString, localDateString } from '../../shared/format/date';
import { DaNumberPipe } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';
import { type Amount, AmountPicker } from '../../shared/ui/amount-picker';
import { Logo } from '../../shared/ui/logo';

/** The diary (SPEC.md F3): one day, four meals, totals against optional targets. */
@Component({
  selector: 'app-diary',
  imports: [FormsModule, RouterLink, DaNumberPipe, AmountPicker, Logo],
  styles: `
    dialog::backdrop {
      background: rgb(0 0 0 / 0.4);
    }
  `,
  template: `
    <main class="page pb-28">
      <header class="flex flex-col gap-3">
        <div class="flex items-center justify-between gap-3">
          <app-logo [height]="28" />
          <nav class="flex items-center gap-4 text-sm">
            <a class="link inline-flex min-h-11 items-center" routerLink="/historik">{{
              t.nav.history
            }}</a>
            <a class="link inline-flex min-h-11 items-center" routerLink="/indstillinger">{{
              t.nav.settings
            }}</a>
          </nav>
        </div>
        <div class="flex items-center justify-between gap-2">
          <button
            type="button"
            class="btn-secondary min-h-11 w-11 px-0"
            (click)="go(-1)"
            [attr.aria-label]="t.diary.prevDay"
          >
            ‹
          </button>
          <div class="text-center">
            <h1 class="text-xl font-bold tracking-tight" data-testid="day-title">{{ title() }}</h1>
            @if (date() !== today()) {
              <button type="button" class="link text-sm" (click)="goTo(today())">
                {{ t.diary.backToToday }}
              </button>
            }
          </div>
          <button
            type="button"
            class="btn-secondary min-h-11 w-11 px-0"
            (click)="go(1)"
            [attr.aria-label]="t.diary.nextDay"
          >
            ›
          </button>
        </div>
      </header>

      <p class="sr-only" aria-live="polite">{{ status() }}</p>
      @if (error()) {
        <p class="alert" role="alert">{{ error() }}</p>
      }
      @if (notice()) {
        <p class="card py-3 text-sm" data-testid="notice">{{ notice() }}</p>
      }

      @if (day(); as d) {
        <section class="card" data-testid="summary">
          @if (d.targets.kcal !== null) {
            @let left = d.targets.kcal - d.totals.kcal;
            <p class="text-4xl font-bold" data-testid="kcal-big">
              {{ (left >= 0 ? left : -left) | daNumber }}
              <span class="text-base font-semibold">{{
                left >= 0 ? t.diary.left : t.diary.over
              }}</span>
            </p>
            <p class="muted text-sm">
              {{ d.totals.kcal | daNumber }} {{ t.diary.eaten }} ·
              {{ t.diary.ofTarget(fmt(d.targets.kcal)) }}
            </p>
            <div
              class="mt-3 h-2 overflow-hidden rounded-full bg-[var(--color-line)]"
              aria-hidden="true"
            >
              <div
                class="h-full rounded-full bg-[var(--color-accent)]"
                [style.width.%]="pct(d.totals.kcal, d.targets.kcal)"
              ></div>
            </div>
          } @else {
            <p class="text-4xl font-bold" data-testid="kcal-big">
              {{ d.totals.kcal | daNumber }}
              <span class="text-base font-semibold">{{ t.diary.eaten }}</span>
            </p>
          }
          <dl class="mt-4 grid grid-cols-3 gap-3 text-sm">
            <div>
              <dt class="muted">{{ t.diary.protein }}</dt>
              <dd class="font-semibold">
                {{ d.totals.protein | daNumber: 1
                }}{{ d.targets.protein !== null ? ' / ' + fmt(d.targets.protein) : '' }} g
              </dd>
              @if (d.targets.protein !== null) {
                <div
                  class="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--color-line)]"
                  aria-hidden="true"
                >
                  <div
                    class="h-full rounded-full bg-[var(--color-accent)]"
                    [style.width.%]="pct(d.totals.protein, d.targets.protein)"
                  ></div>
                </div>
              }
            </div>
            <div>
              <dt class="muted">{{ t.diary.carbs }}</dt>
              <dd class="font-semibold">{{ d.totals.carbs | daNumber: 1 }} g</dd>
            </div>
            <div>
              <dt class="muted">{{ t.diary.fat }}</dt>
              <dd class="font-semibold">{{ d.totals.fat | daNumber: 1 }} g</dd>
            </div>
          </dl>
        </section>

        @if (d.totals.kcal === 0 && isEmpty(d)) {
          <p class="muted text-center">{{ t.diary.emptyDay }}</p>
        }

        @for (meal of meals; track meal) {
          @let m = d.meals[meal];
          <section
            class="card p-0"
            [attr.aria-labelledby]="'meal-' + meal"
            [attr.data-testid]="'meal-' + meal"
          >
            <header class="flex items-center justify-between px-5 pt-4">
              <h2 [id]="'meal-' + meal" class="font-semibold">{{ t.diary.meals[meal] }}</h2>
              <span class="muted text-sm">{{ m.totals.kcal | daNumber }} kcal</span>
            </header>
            <ul class="mt-2">
              @for (e of m.entries; track e.id) {
                <li>
                  <button
                    type="button"
                    class="flex min-h-12 w-full items-center justify-between gap-3 px-5 py-2 text-left hover:bg-[var(--color-line)]/30"
                    (click)="openEdit(e)"
                  >
                    <span>
                      <span class="block">{{ e.foodName }}</span>
                      <span class="muted block text-sm">{{ amountText(e) }}</span>
                    </span>
                    <span class="shrink-0 text-sm font-semibold"
                      >{{ e.nutrition.kcal | daNumber }} kcal</span
                    >
                  </button>
                </li>
              } @empty {
                <li class="muted px-5 py-1 text-sm">{{ t.diary.emptyMeal }}</li>
              }
            </ul>
            <div class="flex flex-wrap gap-x-4 gap-y-1 px-5 pt-1 pb-4 text-sm">
              <a
                class="link inline-flex min-h-11 items-center"
                routerLink="/search"
                [queryParams]="{ dato: date(), maaltid: meal }"
                [attr.aria-label]="t.diary.addTo(t.diary.meals[meal])"
                >+ {{ t.diary.add }}</a
              >
              @if (m.entries.length === 0) {
                <button
                  type="button"
                  class="link min-h-11"
                  (click)="copy(addDaysTo(-1), date(), meal)"
                >
                  {{ t.diary.copyFromYesterday }}
                </button>
              } @else if (date() !== today()) {
                <button type="button" class="link min-h-11" (click)="copy(date(), today(), meal)">
                  {{ t.diary.copyToToday }}
                </button>
              }
              @if (m.entries.length > 0) {
                <button
                  type="button"
                  class="link min-h-11"
                  [attr.aria-label]="t.savedMeals.saveAsLabel(t.diary.meals[meal])"
                  (click)="openSaveMeal(meal)"
                  [attr.data-testid]="'save-meal-' + meal"
                >
                  {{ t.savedMeals.saveAs }}
                </button>
              }
            </div>
          </section>
        }
      } @else if (!error()) {
        <div
          class="flex flex-col gap-6"
          role="status"
          aria-busy="true"
          [attr.aria-label]="t.common.loading"
        >
          <div class="card h-40 animate-pulse"></div>
          <div class="card h-28 animate-pulse"></div>
          <div class="card h-28 animate-pulse"></div>
        </div>
      } @else {
        <button type="button" class="btn-secondary" (click)="load(date())">
          {{ t.common.retry }}
        </button>
      }

      <div
        class="fixed inset-x-0 bottom-0 bg-gradient-to-t from-[var(--color-surface)] via-[var(--color-surface)] to-transparent pt-6 pb-5"
      >
        <div class="mx-auto flex max-w-[480px] gap-3 px-5">
          <a
            class="btn-primary flex flex-1 items-center justify-center text-lg"
            routerLink="/log"
            [queryParams]="{ dato: date(), maaltid: defaultMeal() }"
            >{{ t.diary.logFood }}</a
          >
          <a
            class="btn-secondary flex shrink-0 items-center justify-center bg-[var(--color-surface-raised)]"
            routerLink="/barcode"
            [queryParams]="{ dato: date(), maaltid: defaultMeal() }"
            [attr.aria-label]="t.diary.barcodeLabel"
            data-testid="barcode-link"
            >{{ t.diary.barcode }}</a
          >
        </div>
      </div>
    </main>

    <dialog
      #saveMealDialog
      class="m-auto w-[min(440px,calc(100vw-2rem))] rounded-2xl bg-[var(--color-surface-raised)] p-0 text-[var(--color-ink)]"
      aria-labelledby="save-meal-title"
      (close)="savingMeal.set(null)"
    >
      @if (savingMeal(); as meal) {
        <form class="flex flex-col gap-4 p-5" (submit)="$event.preventDefault(); saveMeal(meal)">
          <h2 id="save-meal-title" class="text-lg font-semibold">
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
      class="m-auto w-[min(440px,calc(100vw-2rem))] rounded-2xl bg-[var(--color-surface-raised)] p-0 text-[var(--color-ink)]"
      aria-labelledby="edit-title"
      (close)="editing.set(null)"
    >
      @if (editing(); as e) {
        <form
          class="flex flex-col gap-4 p-5"
          method="dialog"
          (submit)="$event.preventDefault(); saveEdit()"
        >
          <h2 id="edit-title" class="text-lg font-semibold">{{ e.foodName }}</h2>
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
            <button type="button" class="btn-secondary" (click)="deleteEntry(e)">
              {{ t.diary.edit.delete }}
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

  protected readonly defaultMeal = computed<Meal>(() =>
    this.date() === this.today() ? mealForTime(new Date()) : 'dinner',
  );

  constructor() {
    effect(() => {
      void this.load(this.date());
    });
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

  protected isEmpty(d: DiaryDay): boolean {
    return MEAL_ORDER.every((m) => d.meals[m].entries.length === 0);
  }

  protected addDaysTo(n: number): string {
    return addDays(this.date(), n);
  }

  protected amountText(e: DiaryEntry): string {
    const g = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 1 }).format(e.grams);
    if (e.unit && e.unitCount) {
      const count = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 1 }).format(
        e.unitCount,
      );
      const name =
        e.unitCount > 1
          ? (da.units.plural[e.unit] ?? da.units.names[e.unit])
          : da.units.names[e.unit];
      return `${count} ${name ?? e.unit} · ${g} g`;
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

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
