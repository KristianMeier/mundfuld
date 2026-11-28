import { Component, ElementRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  type FoodCandidate,
  type Per100g,
  RECIPE_SERVINGS_MAX,
  RECIPE_TEXT_MAX,
  type RecipeParseResult,
  SAVED_MEAL_NAME_MAX,
  type SkippedItem,
  hasBetaFeature,
  nutritionForGrams,
  sumMacros,
} from '@mundfuld/shared';
import { FoodService, apiErrorMessage } from '../../core/api/diary.service';
import { ProfileService } from '../../core/api/profile.service';
import { RecipesService } from '../../core/api/recipes.service';
import { DaNumberPipe, formatDa } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';
import { type Amount, AmountPicker } from '../../shared/ui/amount-picker';
import { BackButton } from '../../shared/ui/back-button';
import { Icon } from '../../shared/ui/icon';
import type { ReviewRow } from '../log/review-draft';
import { amountLabel, rowFromItem, skippedLabel } from '../log/review';

type Row = ReviewRow;

/** "4" → 4; anything but a whole number 1–50 → null. */
export function parseServings(text: string): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= RECIPE_SERVINGS_MAX ? n : null;
}

/**
 * Beta "recipes" (TODO 8.7), /opskrift: paste a recipe → review the ingredients (same rows as
 * the logging review: alternatives, amount, delete) and the number of servings → save one
 * serving as a saved meal. The numbers shown come from the matched foods (FCDB/OFF); the server
 * divides by the servings and recomputes when saving.
 */
@Component({
  selector: 'app-recipe',
  imports: [FormsModule, RouterLink, DaNumberPipe, AmountPicker, BackButton, Icon],
  template: `
    <main class="page">
      <header class="flex items-center gap-3">
        <app-back-button link="/search" [label]="t.common.back" />
        <h1 class="title">{{ t.recipes.title }}</h1>
      </header>

      @if (!enabled()) {
        <section class="card flex flex-col gap-3" data-testid="recipes-off">
          <p>{{ t.recipes.off }}</p>
          <a class="btn-secondary" routerLink="/indstillinger">{{ t.recipes.toSettings }}</a>
        </section>
      } @else if (savedName(); as name) {
        <section class="card flex flex-col gap-3" data-testid="recipe-saved">
          <p role="status" class="font-semibold">{{ t.recipes.saved(name) }}</p>
          <a class="btn-primary" routerLink="/search"
            ><app-icon name="search" />{{ t.recipes.toSearch }}</a
          >
          <button type="button" class="btn-secondary" (click)="startOver()">
            <app-icon name="plus" />{{ t.recipes.another }}
          </button>
        </section>
      } @else if (!result()) {
        <form class="flex flex-col gap-4" (ngSubmit)="find()">
          <p class="muted text-[15px]">{{ t.recipes.intro }}</p>
          <div>
            <label class="label" for="recipe-text">{{ t.recipes.textLabel }}</label>
            <textarea
              id="recipe-text"
              name="text"
              class="input min-h-64 py-2"
              rows="10"
              [attr.maxlength]="textMax"
              aria-describedby="recipe-text-hint"
              [placeholder]="t.recipes.textPlaceholder"
              [ngModel]="text()"
              (ngModelChange)="text.set($event)"
            ></textarea>
            <p id="recipe-text-hint" class="muted mt-1 text-sm">{{ t.recipes.textHint }}</p>
          </div>
          @if (error()) {
            <p class="alert" role="alert">{{ error() }}</p>
          }
          <button type="submit" class="btn-primary" data-role="find" [disabled]="busy()">
            <app-icon name="utensils" />{{ busy() ? t.recipes.finding : t.recipes.find }}
          </button>
        </form>
      } @else {
        @let r = result()!;
        @if (r.items.length === 0) {
          <section class="card flex flex-col gap-3" aria-labelledby="no-ingredients">
            <h2 id="no-ingredients" class="heading">{{ t.recipes.noIngredientsTitle }}</h2>
            @for (s of r.skipped; track $index) {
              <p>{{ skipped(s) }}</p>
            }
            @if (r.noRecipeReason) {
              <p>{{ r.noRecipeReason }}</p>
            }
            <button type="button" class="btn-secondary" (click)="edit()">
              <app-icon name="pencil" />{{ t.recipes.tryAgain }}
            </button>
          </section>
        } @else {
          <p class="muted text-[15px]">{{ t.recipes.reviewIntro }}</p>
          @if (r.note) {
            <p class="notice flex gap-2.5" data-testid="ai-note">
              <app-icon name="info" [size]="18" class="mt-0.5 text-[var(--color-accent)]" />
              <span
                ><span class="font-semibold">{{ t.review.aiNote }}:</span> {{ r.note }}</span
              >
            </p>
          }
          @if (r.skipped.length) {
            <ul class="alert flex flex-col gap-1 text-sm" data-testid="skipped">
              @for (s of r.skipped; track $index) {
                <li>{{ skipped(s) }}</li>
              }
            </ul>
          }

          <div class="grid gap-3 sm:grid-cols-[1fr_auto]">
            <div>
              <label class="label" for="recipe-name">{{ t.recipes.nameLabel }}</label>
              <input
                id="recipe-name"
                name="name"
                class="input"
                [attr.maxlength]="nameMax"
                [placeholder]="t.recipes.namePlaceholder"
                [ngModel]="name()"
                (ngModelChange)="name.set($event)"
              />
            </div>
            <div>
              <label class="label" for="recipe-servings">{{ t.recipes.servingsLabel }}</label>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="icon-btn"
                  [attr.aria-label]="t.recipes.fewer"
                  (click)="stepServings(-1)"
                >
                  <app-icon name="minus" [size]="18" />
                </button>
                <input
                  id="recipe-servings"
                  name="servings"
                  class="input num w-20 text-center"
                  inputmode="numeric"
                  aria-describedby="recipe-servings-hint"
                  [attr.aria-invalid]="servings() === null"
                  [ngModel]="servingsText()"
                  (ngModelChange)="servingsText.set($event)"
                />
                <button
                  type="button"
                  class="icon-btn"
                  [attr.aria-label]="t.recipes.more"
                  (click)="stepServings(1)"
                >
                  <app-icon name="plus" [size]="18" />
                </button>
              </div>
            </div>
          </div>
          <p id="recipe-servings-hint" class="muted -mt-2 text-sm" aria-live="polite">
            @if (servings() === null) {
              {{ t.recipes.servingsInvalid }}
            } @else if (!r.servingsStated) {
              {{ t.recipes.servingsGuessed }}
            }
          </p>

          @if (rows().length === 0) {
            <p class="card" data-testid="all-removed">{{ t.recipes.allRemoved }}</p>
          } @else {
            <ul
              class="overflow-hidden rounded-[20px] border border-[var(--color-line)] bg-[var(--color-surface-raised)]"
              data-testid="recipe-items"
            >
              @for (row of rows(); track row.key) {
                <li
                  class="flex flex-col gap-1 border-[var(--color-line)] px-4 pt-3 pb-2 [&+&]:border-t"
                  [attr.data-key]="row.key"
                  [attr.data-review]="row.needsReview"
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
                          <app-icon name="chevronDown" [size]="18" class="muted" />
                        </button>
                      } @else {
                        <p class="pt-2.5 font-semibold">{{ row.aiName }}</p>
                        <p class="muted text-sm">{{ t.review.noMatch }}</p>
                      }
                      @if (row.needsReview && row.candidate) {
                        <p
                          class="mb-1 inline-flex items-center gap-1 rounded-full bg-[var(--color-carbs)]/15 px-2.5 py-0.5 text-[13px] font-semibold"
                        >
                          <app-icon name="alert" [size]="14" />{{ t.review.needsReview }}
                        </p>
                      }
                    </div>
                    <button
                      type="button"
                      class="icon-btn -mr-1 border-transparent bg-transparent text-[var(--color-ink-muted)] hover:text-[var(--color-danger)]"
                      data-role="delete"
                      [attr.aria-label]="t.review.deleteLabel(row.candidate?.name ?? row.aiName)"
                      (click)="remove(row)"
                    >
                      <app-icon name="trash" [size]="19" />
                    </button>
                  </div>
                  <div class="num flex flex-wrap items-center justify-between gap-x-3 text-[15px]">
                    <span class="muted" data-testid="amount">{{ label(row.amount) }}</span>
                    @if (row.candidate; as c) {
                      <span class="ml-auto font-semibold"
                        >{{ nutrition(c, row.amount).kcal | daNumber }} kcal</span
                      >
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
                                  >{{ alt.per100g.kcal | daNumber }} kcal
                                  {{ t.search.per100 }}</span
                                >
                              </button>
                            </li>
                          }
                        </ul>
                      } @else {
                        <p class="muted text-sm">{{ t.recipes.noMatchHint }}</p>
                      }
                    </div>
                  }
                </li>
              }
            </ul>
          }

          <section
            class="card flex flex-col gap-1"
            aria-labelledby="per-serving-title"
            data-testid="per-serving"
          >
            <h2 id="per-serving-title" class="label">{{ t.recipes.perServing }}</h2>
            @if (perServing(); as p) {
              <p class="num text-lg font-bold">
                {{ p.kcal | daNumber }} kcal · {{ p.protein | daNumber: 1 }} g
                {{ t.review.protein }}
              </p>
              <p class="muted num text-sm">
                {{ p.carbs | daNumber: 1 }} g kulhydrat · {{ p.fat | daNumber: 1 }} g fedt ·
                {{ t.recipes.wholeRecipe(kcalText(total().kcal)) }}
              </p>
            } @else {
              <p class="muted">–</p>
            }
          </section>

          @if (unmatched() > 0) {
            <p id="recipe-unmatched" class="muted text-sm" data-testid="unmatched">
              {{ t.recipes.unmatched(unmatched()) }}
            </p>
          }
          @if (error()) {
            <p class="alert" role="alert">{{ error() }}</p>
          }
          <button
            type="button"
            class="btn-primary"
            data-role="save"
            [disabled]="busy() || savable().length === 0"
            [attr.aria-describedby]="unmatched() > 0 ? 'recipe-unmatched' : null"
            (click)="save()"
          >
            <app-icon name="bookmark" />{{ busy() ? t.recipes.saving : t.recipes.save }}
          </button>
          <button type="button" class="btn-quiet self-center text-[15px]" (click)="edit()">
            <app-icon name="pencil" [size]="16" />{{ t.recipes.tryAgain }}
          </button>
        }
      }
    </main>
  `,
})
export class Recipe {
  private readonly recipes = inject(RecipesService);
  private readonly foods = inject(FoodService);
  private readonly profiles = inject(ProfileService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly t = da;
  protected readonly textMax = RECIPE_TEXT_MAX;
  protected readonly nameMax = SAVED_MEAL_NAME_MAX;

  protected readonly enabled = computed(() => hasBetaFeature(this.profiles.profile(), 'recipes'));
  protected readonly text = signal('');
  protected readonly result = signal<RecipeParseResult | null>(null);
  protected readonly rows = signal<Row[]>([]);
  protected readonly name = signal('');
  protected readonly servingsText = signal('4');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly savedName = signal<string | null>(null);
  private readonly unitCache = new Map<string, Row['units']>();

  protected readonly servings = computed(() => parseServings(this.servingsText()));
  protected readonly savable = computed(() =>
    this.rows().filter((r): r is Row & { candidate: FoodCandidate } => r.candidate !== null),
  );
  protected readonly unmatched = computed(() => this.rows().length - this.savable().length);
  /** The whole recipe, from the matched foods' per-100 g values. */
  protected readonly total = computed(() =>
    sumMacros(this.savable().map((r) => nutritionForGrams(r.candidate.per100g, r.amount.grams))),
  );
  protected readonly perServing = computed(() => {
    const n = this.servings();
    if (n === null || this.savable().length === 0) return null;
    const t = this.total();
    return { kcal: t.kcal / n, protein: t.protein / n, carbs: t.carbs / n, fat: t.fat / n };
  });

  protected async find(): Promise<void> {
    const text = this.text().trim();
    if (!text || text.length > RECIPE_TEXT_MAX) {
      this.error.set(da.recipes.textRequired);
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const result = await this.recipes.parse(text);
      this.result.set(result);
      this.rows.set(result.items.map((item, key) => rowFromItem(item, key)));
      this.name.set((result.title ?? '').slice(0, SAVED_MEAL_NAME_MAX));
      this.servingsText.set(String(result.servings));
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** Back to the text (kept) to fix the recipe; the next "Find" is a new AI request. */
  protected edit(): void {
    this.result.set(null);
    this.rows.set([]);
    this.error.set(null);
  }

  protected startOver(): void {
    this.edit();
    this.text.set('');
    this.name.set('');
    this.savedName.set(null);
  }

  protected stepServings(direction: 1 | -1): void {
    const n = this.servings() ?? 4;
    this.servingsText.set(String(Math.min(RECIPE_SERVINGS_MAX, Math.max(1, n + direction))));
  }

  protected label(a: Amount): string {
    return amountLabel(a);
  }

  protected skipped(s: SkippedItem): string {
    return skippedLabel(s);
  }

  protected kcalText(kcal: number): string {
    return formatDa(kcal, 0);
  }

  protected per100(c: FoodCandidate): Per100g {
    return { ...c.per100g, fiber: null, sugar: null, salt: null };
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
  }

  protected remove(row: Row): void {
    this.rows.update((rows) => rows.filter((r) => r.key !== row.key));
    setTimeout(() =>
      this.host.nativeElement.querySelector<HTMLElement>('button[data-role=save]')?.focus(),
    );
  }

  protected async save(): Promise<void> {
    const name = this.name().trim();
    if (!name || name.length > SAVED_MEAL_NAME_MAX) {
      this.error.set(da.recipes.nameRequired);
      return;
    }
    const servings = this.servings();
    if (servings === null) {
      this.error.set(da.recipes.servingsInvalid);
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const meal = await this.recipes.save({
        name,
        servings,
        items: this.savable().map((r) => ({ foodId: r.candidate.foodId, grams: r.amount.grams })),
      });
      this.savedName.set(meal.name);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
