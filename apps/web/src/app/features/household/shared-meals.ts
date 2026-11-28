import { Component, computed, inject, output, signal } from '@angular/core';
import {
  MEAL_ORDER,
  type Meal,
  type SharedMealItem,
  type SharedMealSuggestion,
  nutritionForGrams,
  sumMacros,
} from '@mundfuld/shared';
import { apiErrorMessage } from '../../core/api/diary.service';
import { HouseholdService } from '../../core/api/household.service';
import { formatDayDa } from '../../shared/format/date';
import { formatDa, parseDaNumber } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';
import { Icon } from '../../shared/ui/icon';
import { expiryDay } from './household-settings';

/** The receiver's own portion of one item: on/off and grams. */
type Portion = { on: boolean; grams: number | null };

const FACTORS = [0.5, 1, 1.5, 2] as const;

/** unitCount scaled with the grams (e.g. 2 skiver → 3 skiver at 1½), or no unit at all. */
export function scaledUnit(
  item: Pick<SharedMealItem, 'grams' | 'unit' | 'unitCount'>,
  grams: number,
): { unit: string | null; unitCount: number | null } {
  if (!item.unit || item.unitCount === null || item.grams <= 0)
    return { unit: null, unitCount: null };
  const count = Math.round(((item.unitCount * grams) / item.grams) * 100) / 100;
  return count > 0 && count <= 100
    ? { unit: item.unit, unitCount: count }
    : { unit: null, unitCount: null };
}

/**
 * Diary: meals other members of the household shared with me (beta "household"). Nothing is
 * in my diary until I adjust my own portion and press "Gem i min dagbog"; "Nej tak" removes
 * the suggestion. Nutrition is shown from the food data and computed again on the server.
 */
@Component({
  selector: 'app-shared-meals',
  imports: [Icon],
  template: `
    @if (suggestions().length) {
      <section
        class="card flex flex-col gap-4"
        aria-labelledby="shared-meals-h"
        data-testid="shared-meals"
      >
        <h2 id="shared-meals-h" class="heading flex items-center gap-2">
          <app-icon name="users" [size]="18" />{{ t.suggestionsTitle }}
        </h2>
        @for (s of suggestions(); track s.id) {
          <article
            class="flex flex-col gap-3 border-t border-[var(--color-line)] pt-3 first-of-type:border-t-0 first-of-type:pt-0"
            [attr.aria-labelledby]="'sm-' + s.id"
            data-role="suggestion"
          >
            <div>
              <p class="font-semibold" [id]="'sm-' + s.id">
                {{ t.suggestionFrom(s.fromFirstName, mealName(s.meal), day(s.date)) }}
              </p>
              <p class="muted text-sm">{{ t.suggestionHint }}</p>
            </div>

            <div
              class="flex flex-wrap items-center gap-2"
              role="group"
              [attr.aria-label]="t.portion"
            >
              <span class="muted text-sm">{{ t.portion }}</span>
              @for (f of factors; track f) {
                <button
                  type="button"
                  class="btn-quiet rounded-full border border-[var(--color-line)] px-3 text-sm"
                  [attr.aria-label]="t.portionLabel(factorText(f))"
                  (click)="scale(s, f)"
                >
                  {{ factorText(f) }}×
                </button>
              }
            </div>

            <ul class="flex flex-col gap-2">
              @for (item of s.items; track item.id) {
                <li class="flex items-center gap-3">
                  <input
                    type="checkbox"
                    [checked]="portion(s.id, item).on"
                    (change)="setOn(s.id, item, $any($event.target).checked)"
                    [attr.aria-label]="t.include(item.foodName)"
                  />
                  <span class="min-w-0 flex-1">
                    <span class="block font-medium">{{ item.foodName }}</span>
                    <span class="muted num block text-sm">{{ kcalOf(s.id, item) }} kcal</span>
                  </span>
                  <input
                    class="input num w-24 text-right"
                    inputmode="decimal"
                    [value]="gramsText(s.id, item)"
                    [disabled]="!portion(s.id, item).on"
                    (input)="setGrams(s.id, item, $any($event.target).value)"
                    [attr.aria-label]="t.gramsLabel(item.foodName)"
                    data-role="suggestion-grams"
                  />
                  <span class="muted text-sm" aria-hidden="true">g</span>
                </li>
              }
            </ul>

            <p class="num font-semibold" aria-live="polite">{{ totalText(s) }}</p>

            <div class="flex flex-wrap items-end gap-3">
              <div>
                <label class="label" [for]="'sm-meal-' + s.id">{{ t.saveTo }}</label>
                <select
                  class="input"
                  [id]="'sm-meal-' + s.id"
                  [value]="mealOf(s)"
                  (change)="setMeal(s.id, $any($event.target).value)"
                >
                  @for (m of meals; track m) {
                    <option [value]="m" [selected]="m === mealOf(s)">{{ mealName(m) }}</option>
                  }
                </select>
              </div>
              <button
                type="button"
                class="btn-primary w-auto px-5"
                [disabled]="busy()"
                (click)="save(s)"
                data-role="suggestion-save"
              >
                {{ busy() ? t.saving : t.save }}
              </button>
              <button
                type="button"
                class="btn-secondary px-4"
                [disabled]="busy()"
                (click)="dismiss(s)"
                data-role="suggestion-dismiss"
              >
                {{ t.dismiss }}
              </button>
            </div>
            <p class="muted text-xs">{{ t.expires(expiry(s.expiresAt)) }}</p>
            @if (errors()[s.id]; as e) {
              <p class="alert" role="alert">{{ e }}</p>
            }
          </article>
        }
      </section>
    }
    <p class="sr-only" aria-live="polite">{{ status() }}</p>
  `,
})
export class SharedMeals {
  private readonly api = inject(HouseholdService);

  /** Emits after a suggestion was saved into the diary (the diary reloads). */
  readonly saved = output<string>();

  protected readonly t = da.household;
  protected readonly meals = MEAL_ORDER;
  protected readonly factors = FACTORS;
  protected readonly suggestions = signal<SharedMealSuggestion[]>([]);
  private readonly portions = signal<Record<string, Portion>>({});
  private readonly chosenMeal = signal<Record<string, Meal>>({});
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  protected readonly status = signal('');
  readonly count = computed(() => this.suggestions().length);

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    try {
      this.suggestions.set(await this.api.incoming());
    } catch {
      // A beta extra: the diary works without it.
      this.suggestions.set([]);
    }
  }

  private key(id: string, item: SharedMealItem): string {
    return `${id}:${item.id}`;
  }

  protected portion(id: string, item: SharedMealItem): Portion {
    return this.portions()[this.key(id, item)] ?? { on: true, grams: item.grams };
  }

  private setPortion(id: string, item: SharedMealItem, p: Portion): void {
    this.portions.update((all) => ({ ...all, [this.key(id, item)]: p }));
  }

  protected setOn(id: string, item: SharedMealItem, on: boolean): void {
    this.setPortion(id, item, { ...this.portion(id, item), on });
  }

  protected setGrams(id: string, item: SharedMealItem, value: string): void {
    const n = parseDaNumber(value);
    this.setPortion(id, item, { ...this.portion(id, item), grams: n !== null && n > 0 ? n : null });
  }

  protected scale(s: SharedMealSuggestion, factor: number): void {
    for (const item of s.items) {
      this.setPortion(s.id, item, {
        ...this.portion(s.id, item),
        grams: Math.round(item.grams * factor),
      });
    }
  }

  protected gramsText(id: string, item: SharedMealItem): string {
    const g = this.portion(id, item).grams;
    return g === null ? '' : formatDa(g, 1);
  }

  protected kcalOf(id: string, item: SharedMealItem): string {
    const g = this.portion(id, item).grams ?? 0;
    return formatDa(nutritionForGrams(item.per100g, g).kcal);
  }

  protected totalText(s: SharedMealSuggestion): string {
    const total = sumMacros(
      s.items
        .filter((i) => this.portion(s.id, i).on)
        .map((i) => nutritionForGrams(i.per100g, this.portion(s.id, i).grams ?? 0)),
    );
    return `${formatDa(total.kcal)} kcal · ${formatDa(total.protein, 1)} g protein`;
  }

  protected mealOf(s: SharedMealSuggestion): Meal {
    return this.chosenMeal()[s.id] ?? s.meal;
  }

  protected setMeal(id: string, meal: Meal): void {
    this.chosenMeal.update((all) => ({ ...all, [id]: meal }));
  }

  protected mealName(m: Meal): string {
    return da.diary.meals[m];
  }

  protected day(date: string): string {
    return formatDayDa(date);
  }

  protected expiry(iso: string): string {
    return expiryDay(iso);
  }

  protected factorText(f: number): string {
    return f === 0.5 ? '½' : f === 1.5 ? '1½' : String(f);
  }

  private setError(id: string, message: string | null): void {
    this.errors.update((all) => {
      const next = { ...all };
      if (message === null) delete next[id];
      else next[id] = message;
      return next;
    });
  }

  protected async save(s: SharedMealSuggestion): Promise<void> {
    const items = s.items
      .map((item) => ({ item, p: this.portion(s.id, item) }))
      .filter(({ p }) => p.on);
    if (items.length === 0 || items.some(({ p }) => p.grams === null || p.grams > 5000)) {
      this.setError(s.id, items.length === 0 ? this.t.nothingSelected : this.t.gramsInvalid);
      return;
    }
    this.busy.set(true);
    this.setError(s.id, null);
    try {
      await this.api.acceptShare(s.id, {
        date: s.date,
        meal: this.mealOf(s),
        items: items.map(({ item, p }) => ({
          itemId: item.id,
          grams: p.grams as number,
          ...scaledUnit(item, p.grams as number),
        })),
      });
      this.suggestions.update((list) => list.filter((x) => x.id !== s.id));
      this.status.set(this.t.saved);
      this.saved.emit(this.t.saved);
    } catch (err) {
      this.setError(s.id, apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async dismiss(s: SharedMealSuggestion): Promise<void> {
    this.busy.set(true);
    try {
      await this.api.dismissShare(s.id);
      this.suggestions.update((list) => list.filter((x) => x.id !== s.id));
      this.status.set(this.t.dismissed);
    } catch (err) {
      this.setError(s.id, apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
