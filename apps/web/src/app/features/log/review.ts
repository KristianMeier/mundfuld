import {
  Component,
  ElementRef,
  type OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  type FoodCandidate,
  MEAL_ORDER,
  type Meal,
  type ParseResult,
  type Per100g,
  type SkippedItem,
  hasBetaFeature,
  nutritionForGrams,
  sumMacros,
} from '@mundfuld/shared';
import { DiaryService, FoodService, apiErrorMessage } from '../../core/api/diary.service';
import { localDateString } from '../../shared/format/date';
import { DaNumberPipe, formatDa } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';
import { type Amount, AmountPicker } from '../../shared/ui/amount-picker';
import { Icon } from '../../shared/ui/icon';
import { SourceInfo } from '../../shared/ui/source-info';
import { ProfileService } from '../../core/api/profile.service';
import {
  type AiLogSource,
  type PickTarget,
  ReviewDraftService,
  type ReviewRow,
} from './review-draft';

type Row = ReviewRow;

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

/** "Vi har ikke taget 5 kg kartofler med – …" */
export function skippedLabel(s: SkippedItem): string {
  const amount =
    s.grams >= 1000 ? `${formatDa(s.grams / 1000, 1)} kg` : `${formatDa(s.grams, 1)} g`;
  return da.review.skipped(amount, s.aiName);
}

function fullPer100g(c: FoodCandidate): Per100g {
  return { ...c.per100g, fiber: null, sugar: null, salt: null };
}

/**
 * Review screen (SPEC.md F5): the user checks and corrects every AI item before anything is
 * saved. Names and nutrition come from FCDB; the server recomputes nutrition when saving.
 * "Søg selv" and "Tilføj vare manuelt" open /search in pick mode; the review is kept in
 * ReviewDraftService meanwhile and restored with the chosen food.
 */
@Component({
  selector: 'app-review',
  imports: [FormsModule, RouterLink, DaNumberPipe, AmountPicker, Icon, SourceInfo],
  host: { class: 'flex flex-col gap-4' },
  template: `
    @if (result().items.length === 0) {
      <section class="card flex flex-col gap-4" aria-labelledby="no-items-title">
        <h2 id="no-items-title" class="heading">
          {{ result().skipped.length ? t.review.skippedTitle : t.review.noItemsTitle }}
        </h2>
        @if (result().skipped.length) {
          <ul class="flex flex-col gap-2" data-testid="skipped">
            @for (s of result().skipped; track $index) {
              <li>{{ skipped(s) }}</li>
            }
          </ul>
        } @else {
          <p>{{ result().noFoodReason || t.review.noItems }}</p>
        }
        <div class="flex flex-col gap-3">
          <button type="button" class="btn-primary" (click)="retry.emit()">
            <app-icon name="refresh" />{{ t.review.tryAgain }}
          </button>
          <a class="btn-secondary" routerLink="/search" [queryParams]="searchParams()"
            ><app-icon name="search" />{{ t.review.searchManually }}</a
          >
        </div>
      </section>
    } @else {
      <p class="muted -mt-2 text-[15px]">{{ t.review.intro }}</p>
      @if (result().note) {
        <p class="notice flex gap-2.5" data-testid="ai-note">
          <app-icon name="info" [size]="18" class="mt-0.5 text-[var(--color-accent)]" />
          <span
            ><span class="font-semibold">{{ t.review.aiNote }}:</span> {{ result().note }}</span
          >
        </p>
      }
      @if (result().skipped.length) {
        <ul class="alert flex flex-col gap-1 text-sm" data-testid="skipped">
          @for (s of result().skipped; track $index) {
            <li>{{ skipped(s) }}</li>
          }
        </ul>
      }

      @if (rows().length === 0) {
        <section class="card flex flex-col gap-3" aria-labelledby="all-removed-title">
          <h2 id="all-removed-title" class="heading" tabindex="-1" data-testid="all-removed">
            {{ t.review.allRemovedTitle }}
          </h2>
          <p>{{ t.review.allRemoved }}</p>
          <button type="button" class="btn-secondary" (click)="retry.emit()">
            {{ t.review.tryAgain }}
          </button>
        </section>
      } @else {
        <ul
          class="overflow-hidden rounded-[20px] border border-[var(--color-line)] bg-[var(--color-surface-raised)]"
          data-testid="review-items"
        >
          @for (row of rows(); track row.key) {
            <li
              class="flex flex-col gap-1 border-[var(--color-line)] px-4 pt-3 pb-2 [&+&]:border-t"
              [style.background]="
                row.needsReview ? 'color-mix(in srgb, var(--color-carbs) 8%, transparent)' : null
              "
              [attr.data-review]="row.needsReview"
              [attr.data-key]="row.key"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  @if (row.candidate; as c) {
                    <button
                      type="button"
                      class="inline-flex min-h-11 items-center gap-1 text-left font-semibold"
                      data-role="swap"
                      [attr.aria-expanded]="row.open === 'alternatives'"
                      [attr.aria-label]="t.review.showAlternatives(c.name)"
                      (click)="toggle(row, 'alternatives')"
                    >
                      <span>{{ c.name }}</span>
                      <app-icon
                        name="chevronDown"
                        [size]="18"
                        class="muted transition"
                        [class.rotate-180]="row.open === 'alternatives'"
                      />
                    </button>
                  } @else {
                    <p class="pt-2.5 font-semibold">{{ row.aiName }}</p>
                    <p class="muted text-sm">{{ t.review.noMatch }}</p>
                  }
                  @if (row.needsReview) {
                    <p
                      class="mb-1 inline-flex items-center gap-1 rounded-full bg-[var(--color-carbs)]/15 px-2.5 py-0.5 text-[13px] font-semibold"
                    >
                      <app-icon name="alert" [size]="14" />
                      {{ t.review.needsReview }}
                    </p>
                  }
                </div>
                <button
                  type="button"
                  class="icon-btn -mr-1 border-transparent bg-transparent text-[var(--color-ink-muted)] hover:text-[var(--color-danger)]"
                  data-role="delete"
                  [attr.aria-label]="t.review.deleteLabel(row.candidate?.name ?? row.aiName)"
                  [attr.title]="t.review.delete"
                  (click)="remove(row)"
                >
                  <app-icon name="trash" [size]="19" />
                </button>
              </div>

              <div class="num flex flex-wrap items-center justify-between gap-x-3 text-[15px]">
                <span class="muted" data-testid="amount">{{ label(row.amount) }}</span>
                @if (row.candidate; as c) {
                  <span class="ml-auto inline-flex items-center text-right font-semibold">
                    {{ nutrition(c, row.amount).kcal | daNumber }} kcal ·
                    {{ nutrition(c, row.amount).protein | daNumber: 1 }} g {{ t.review.protein }}
                  </span>
                  @if (sourcesOn()) {
                    <app-source-info [foodId]="c.foodId" [name]="c.name" [aiFound]="true" />
                  }
                }
              </div>

              @if (row.candidate; as c) {
                <button
                  type="button"
                  class="btn-quiet -ml-3 self-start text-[15px]"
                  [attr.aria-expanded]="row.open === 'amount'"
                  [attr.aria-label]="
                    row.open === 'amount'
                      ? t.review.doneAmountLabel(c.name)
                      : t.review.editAmountLabel(c.name)
                  "
                  (click)="toggle(row, 'amount')"
                >
                  <app-icon [name]="row.open === 'amount' ? 'check' : 'pencil'" [size]="16" />{{
                    row.open === 'amount' ? t.review.doneAmount : t.review.editAmount
                  }}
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
                <div
                  class="mb-1 flex flex-col gap-1 rounded-[14px] bg-[var(--color-surface-sunken)] px-3 py-2"
                >
                  @if (row.alternatives.length) {
                    <p class="label">{{ t.review.alternatives }}</p>
                    <ul class="divide-y divide-[var(--color-line)]">
                      @for (alt of row.alternatives; track alt.foodId) {
                        <li>
                          <button
                            type="button"
                            class="flex min-h-11 w-full items-center justify-between gap-3 py-2 text-left text-sm hover:text-[var(--color-accent)]"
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
                    class="btn-quiet -ml-3 self-start text-[15px]"
                    routerLink="/search"
                    [queryParams]="pickParams(row.key)"
                    (click)="stash()"
                    ><app-icon name="search" [size]="16" />{{ t.review.searchSelf }}</a
                  >
                </div>
              }
            </li>
          }
        </ul>

        <a
          class="btn-quiet self-start text-[15px]"
          routerLink="/search"
          [queryParams]="pickParams('new')"
          (click)="stash()"
          ><app-icon name="plus" [size]="18" />{{ t.review.addManually }}</a
        >

        <p
          class="num flex items-baseline justify-between px-1 text-lg font-bold"
          data-testid="total"
        >
          <span>{{ t.review.total }}</span>
          <span
            >{{ total().kcal | daNumber }} kcal · {{ total().protein | daNumber: 1 }} g
            {{ t.review.protein }}</span
          >
        </p>

        <div class="mt-1">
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

        @if (unmatched() > 0) {
          <p id="review-unmatched" class="muted text-sm" data-testid="unmatched">
            {{ t.review.unmatched(unmatched()) }}
          </p>
        }
        <button
          type="button"
          class="btn-primary"
          data-role="save"
          [disabled]="busy() || savable().length === 0"
          [attr.aria-describedby]="unmatched() > 0 ? 'review-unmatched' : null"
          (click)="save()"
        >
          <app-icon name="check" />{{ busy() ? t.review.saving : t.review.save }}
        </button>
      }
      @if (rows().length === 0) {
        <a
          class="btn-quiet self-center text-[15px]"
          routerLink="/search"
          [queryParams]="pickParams('new')"
          (click)="stash()"
          ><app-icon name="plus" [size]="18" />{{ t.review.addManually }}</a
        >
      }
    }
  `,
})
export class Review implements OnInit {
  private readonly diary = inject(DiaryService);
  private readonly foods = inject(FoodService);
  private readonly router = inject(Router);
  private readonly drafts = inject(ReviewDraftService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly profiles = inject(ProfileService);

  readonly result = input.required<ParseResult>();
  readonly date = input.required<string>();
  readonly initialMeal = input.required<Meal>();
  /** 'voice' when the items came from a recording (M5). */
  readonly logSource = input<AiLogSource>('text');
  readonly retry = output<void>();

  protected readonly t = da;
  protected readonly meals = MEAL_ORDER;
  protected meal: Meal = 'breakfast';

  /** Beta "sources": ⓘ next to each row's numbers. */
  protected readonly sourcesOn = computed(() => hasBetaFeature(this.profiles.profile(), 'sources'));
  protected readonly rows = signal<Row[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly unitCache = new Map<string, Row['units']>();
  private nextKey = 0;

  protected readonly savable = computed(() =>
    this.rows().filter((r): r is Row & { candidate: FoodCandidate } => r.candidate !== null),
  );
  /** Rows without a food: not saved and not in the total. */
  protected readonly unmatched = computed(() => this.rows().length - this.savable().length);
  protected readonly total = computed(() =>
    sumMacros(this.savable().map((r) => this.nutrition(r.candidate, r.amount))),
  );
  protected readonly searchParams = computed(() => ({ dato: this.date(), maaltid: this.meal }));

  ngOnInit(): void {
    const restored = this.drafts.restore(this.result().aiRequestId);
    if (restored) {
      this.meal = restored.draft.meal;
      this.rows.set(restored.draft.rows);
      this.nextKey = restored.draft.nextKey;
      if (restored.focusKey !== null) this.focusRow(restored.focusKey);
      return;
    }
    this.meal = this.initialMeal();
    const items = this.result().items;
    this.nextKey = items.length;
    this.rows.set(
      items.map((item, key) => ({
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

  protected skipped(s: SkippedItem): string {
    return skippedLabel(s);
  }

  protected per100(c: FoodCandidate): Per100g {
    return fullPer100g(c);
  }

  protected nutrition(c: FoodCandidate, a: Amount) {
    return nutritionForGrams(c.per100g, a.grams);
  }

  protected pickParams(target: PickTarget) {
    return { pick: target, dato: this.date(), maaltid: this.meal };
  }

  /** Keeps the review while the user picks a food on /search (the link navigates). */
  protected stash(): void {
    this.drafts.stash({
      result: this.result(),
      logSource: this.logSource(),
      date: this.date(),
      meal: this.meal,
      rows: this.rows().map((r) => ({ ...r, open: 'none' })),
      nextKey: this.nextKey,
    });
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
        // The user may have picked another food while the units were loading.
        const current = this.rows().find((r) => r.key === row.key);
        if (current?.candidate?.foodId === id) this.update(row.key, { units });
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
    this.focusRow(row.key);
  }

  protected remove(row: Row): void {
    const rows = this.rows();
    const index = rows.findIndex((r) => r.key === row.key);
    const next = rows[index + 1];
    this.rows.set(rows.filter((r) => r.key !== row.key));
    if (next) this.focusRow(next.key);
    else if (this.rows().length) this.focusLater('button[data-role=save]');
    else this.focusLater('[data-testid=all-removed]');
  }

  /** Focus a row's "Skift vare" button (or its first button) after the next render. */
  private focusRow(key: number): void {
    this.focusLater(`li[data-key="${key}"] [data-role=swap], li[data-key="${key}"] button`);
  }

  private focusLater(selector: string): void {
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus());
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
          logSource: this.logSource(),
        })),
      });
      this.drafts.clear();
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
