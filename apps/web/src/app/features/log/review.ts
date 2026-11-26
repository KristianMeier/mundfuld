import { Component, type OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  type FoodCandidate,
  MEAL_ORDER,
  type Meal,
  type ParseResult,
  type Per100g,
  type PortionUnit,
  nutritionForGrams,
  sumMacros,
} from '@mundfuld/shared';
import { DiaryService, FoodService, apiErrorMessage } from '../../core/api/diary.service';
import { localDateString } from '../../shared/format/date';
import { DaNumberPipe, formatDa } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';
import { type Amount, AmountPicker } from '../../shared/ui/amount-picker';

type Row = {
  key: number;
  aiName: string;
  candidate: FoodCandidate | null;
  alternatives: FoodCandidate[];
  amount: Amount;
  needsReview: boolean;
  open: 'none' | 'alternatives' | 'amount';
  units: PortionUnit[] | null;
};

/** "2 skiver ≈ 90 g" or "90 g". */
export function amountLabel(a: Amount): string {
  const grams = `${formatDa(a.grams, 1)} g`;
  if (!a.unit || !a.unitCount) return grams;
  const unit =
    a.unitCount === 1
      ? (da.units.names[a.unit] ?? a.unit)
      : (da.units.plural[a.unit] ?? da.units.names[a.unit] ?? a.unit);
  return `${formatDa(a.unitCount, 1)} ${unit} ≈ ${grams}`;
}

function fullPer100g(c: FoodCandidate): Per100g {
  return { ...c.per100g, fiber: null, sugar: null, salt: null };
}

/**
 * Review screen (SPEC.md F5): the user checks and corrects every AI item before anything is
 * saved. Names and nutrition come from FCDB; the server recomputes nutrition when saving.
 */
@Component({
  selector: 'app-review',
  imports: [FormsModule, RouterLink, DaNumberPipe, AmountPicker],
  template: `
    @if (rows().length === 0) {
      <section class="card flex flex-col gap-4" aria-labelledby="no-items-title">
        <h2 id="no-items-title" class="text-lg font-semibold">{{ t.review.noItemsTitle }}</h2>
        <p>{{ result().noFoodReason || t.review.noItems }}</p>
        <div class="flex flex-col gap-3">
          <button type="button" class="btn-primary" (click)="retry.emit()">
            {{ t.review.tryAgain }}
          </button>
          <a
            class="btn-secondary flex items-center justify-center"
            routerLink="/search"
            [queryParams]="searchParams()"
            >{{ t.review.searchManually }}</a
          >
        </div>
      </section>
    } @else {
      <p class="muted text-sm">{{ t.review.intro }}</p>
      @if (result().note) {
        <p class="card text-sm" data-testid="ai-note">
          <span class="font-semibold">{{ t.review.aiNote }}:</span> {{ result().note }}
        </p>
      }

      <ul class="flex flex-col gap-3" data-testid="review-items">
        @for (row of rows(); track row.key) {
          <li
            class="card flex flex-col gap-3 p-4"
            [class.border-amber-500]="row.needsReview"
            [attr.data-review]="row.needsReview"
          >
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                @if (row.candidate; as c) {
                  <button
                    type="button"
                    class="min-h-11 text-left font-semibold underline-offset-4 hover:underline"
                    [attr.aria-expanded]="row.open === 'alternatives'"
                    [attr.aria-label]="t.review.showAlternatives(c.name)"
                    (click)="toggle(row, 'alternatives')"
                  >
                    {{ c.name }}
                  </button>
                } @else {
                  <p class="min-h-11 font-semibold">{{ row.aiName }}</p>
                  <p class="muted text-sm">{{ t.review.noMatch }}</p>
                }
                @if (row.needsReview) {
                  <p
                    class="mt-1 inline-block rounded-md bg-amber-100 px-2 py-0.5 text-sm font-semibold text-amber-900"
                  >
                    {{ t.review.needsReview }}
                  </p>
                }
              </div>
              <button
                type="button"
                class="btn-secondary min-h-11 shrink-0 px-3 text-sm"
                [attr.aria-label]="t.review.deleteLabel(row.candidate?.name ?? row.aiName)"
                (click)="remove(row)"
              >
                {{ t.review.delete }}
              </button>
            </div>

            <div class="flex items-center justify-between gap-3 text-sm">
              <span data-testid="amount">{{ label(row.amount) }}</span>
              @if (row.candidate; as c) {
                <span class="text-right">
                  {{ nutrition(c, row.amount).kcal | daNumber }} kcal ·
                  {{ nutrition(c, row.amount).protein | daNumber: 1 }} g {{ t.review.protein }}
                </span>
              }
            </div>

            @if (row.candidate) {
              <button
                type="button"
                class="link min-h-11 self-start text-sm"
                [attr.aria-expanded]="row.open === 'amount'"
                (click)="toggle(row, 'amount')"
              >
                {{ row.open === 'amount' ? t.review.doneAmount : t.review.editAmount }}
              </button>
            }

            @if (row.open === 'amount' && row.candidate && row.units) {
              <app-amount-picker
                [per100g]="per100(row.candidate)"
                [portionUnits]="row.units"
                [initial]="row.amount"
                (amountChange)="setAmount(row, $event)"
              />
            }

            @if (row.open === 'alternatives' || !row.candidate) {
              <div class="flex flex-col gap-1">
                @if (row.alternatives.length) {
                  <p class="label">{{ t.review.alternatives }}</p>
                  <ul class="divide-y divide-[var(--color-line)]">
                    @for (alt of row.alternatives; track alt.foodId) {
                      <li>
                        <button
                          type="button"
                          class="flex min-h-11 w-full items-center justify-between gap-3 py-2 text-left text-sm hover:bg-[var(--color-line)]/30"
                          (click)="choose(row, alt)"
                        >
                          <span>{{ alt.name }}</span>
                          <span class="muted shrink-0"
                            >{{ alt.per100g.kcal | daNumber }} kcal {{ t.search.per100 }}</span
                          >
                        </button>
                      </li>
                    }
                  </ul>
                } @else if (!row.candidate) {
                  <p class="muted text-sm">{{ t.review.noMatchHint }}</p>
                }
                <a
                  class="link inline-flex min-h-11 items-center text-sm"
                  routerLink="/search"
                  [queryParams]="searchParams()"
                  >{{ t.review.searchSelf }}</a
                >
              </div>
            }
          </li>
        }
      </ul>

      <p class="flex justify-between px-1 font-semibold" data-testid="total">
        <span>{{ t.review.total }}</span>
        <span
          >{{ total().kcal | daNumber }} kcal · {{ total().protein | daNumber: 1 }} g
          {{ t.review.protein }}</span
        >
      </p>

      <div>
        <label class="label" for="review-meal">{{ t.review.meal }}</label>
        <select id="review-meal" class="input" [(ngModel)]="meal">
          @for (m of meals; track m) {
            <option [value]="m">{{ t.diary.meals[m] }}</option>
          }
        </select>
      </div>

      @if (error()) {
        <p class="alert" role="alert">{{ error() }}</p>
      }

      <button
        type="button"
        class="btn-primary"
        [disabled]="busy() || savable().length === 0"
        (click)="save()"
      >
        {{ busy() ? t.review.saving : t.review.save }}
      </button>
      <a
        class="link inline-flex min-h-11 items-center justify-center"
        routerLink="/search"
        [queryParams]="searchParams()"
        >{{ t.review.addManually }}</a
      >
    }
  `,
})
export class Review implements OnInit {
  private readonly diary = inject(DiaryService);
  private readonly foods = inject(FoodService);
  private readonly router = inject(Router);

  readonly result = input.required<ParseResult>();
  readonly date = input.required<string>();
  readonly initialMeal = input.required<Meal>();
  readonly retry = output<void>();

  protected readonly t = da;
  protected readonly meals = MEAL_ORDER;
  protected meal: Meal = 'breakfast';

  protected readonly rows = signal<Row[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly unitCache = new Map<string, PortionUnit[]>();

  protected readonly savable = computed(() =>
    this.rows().filter((r): r is Row & { candidate: FoodCandidate } => r.candidate !== null),
  );
  protected readonly total = computed(() =>
    sumMacros(this.savable().map((r) => this.nutrition(r.candidate, r.amount))),
  );
  protected readonly searchParams = computed(() => ({ dato: this.date(), maaltid: this.meal }));

  ngOnInit(): void {
    this.meal = this.initialMeal();
    this.rows.set(
      this.result().items.map((item, key) => ({
        key,
        aiName: item.aiName,
        candidate: item.match,
        alternatives: item.alternatives,
        amount: {
          grams: item.quantity.grams,
          unit: item.quantity.unit ?? null,
          unitCount: item.quantity.unitCount ?? null,
        },
        needsReview: item.needsReview,
        open: 'none',
        units: null,
      })),
    );
  }

  protected label(a: Amount): string {
    return amountLabel(a);
  }

  protected per100(c: FoodCandidate): Per100g {
    return fullPer100g(c);
  }

  protected nutrition(c: FoodCandidate, a: Amount) {
    return nutritionForGrams(c.per100g, a.grams);
  }

  private update(key: number, patch: Partial<Row>): void {
    this.rows.update((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  protected async toggle(row: Row, panel: 'alternatives' | 'amount'): Promise<void> {
    const open = row.open === panel ? 'none' : panel;
    this.update(row.key, { open });
    if (open === 'amount' && row.candidate && !row.units) {
      const id = row.candidate.foodId;
      try {
        const units = this.unitCache.get(id) ?? (await this.foods.detail(id)).portionUnits;
        this.unitCache.set(id, units);
        this.update(row.key, { units });
      } catch (err) {
        this.error.set(apiErrorMessage(err));
      }
    }
  }

  protected setAmount(row: Row, amount: Amount | null): void {
    if (amount) this.update(row.key, { amount });
  }

  /** Picking an alternative keeps the grams; the old match becomes an alternative. */
  protected choose(row: Row, alt: FoodCandidate): void {
    const others = row.alternatives.filter((a) => a.foodId !== alt.foodId);
    this.update(row.key, {
      candidate: alt,
      alternatives: row.candidate ? [row.candidate, ...others] : others,
      amount: { grams: row.amount.grams, unit: null, unitCount: null },
      needsReview: false,
      open: 'none',
      units: null,
    });
  }

  protected remove(row: Row): void {
    this.rows.update((rows) => rows.filter((r) => r.key !== row.key));
  }

  protected async save(): Promise<void> {
    const items = this.savable();
    if (items.length === 0) {
      this.error.set(da.review.nothingToSave);
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.diary.add({
        date: this.date(),
        meal: this.meal,
        aiRequestId: this.result().aiRequestId,
        items: items.map((r) => ({
          foodId: r.candidate.foodId,
          grams: r.amount.grams,
          unit: r.amount.unit,
          unitCount: r.amount.unitCount,
          logSource: 'text' as const,
        })),
      });
      await this.router.navigate(['/'], {
        queryParams: this.date() === localDateString() ? {} : { dato: this.date() },
      });
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
