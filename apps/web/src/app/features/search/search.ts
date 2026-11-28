import {
  Component,
  type ElementRef,
  afterNextRender,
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
  type FoodDetail,
  type FoodSummary,
  MEAL_ORDER,
  type Meal,
  Meal as MealSchema,
  type SavedMeal,
  hasCompleteNutrition,
  hasBetaFeature,
  mealForTime,
  nutritionForGrams,
} from '@mundfuld/shared';
import { BarcodeService } from '../../core/api/barcode.service';
import { DiaryService, FoodService, apiErrorMessage } from '../../core/api/diary.service';
import { SavedMealsService } from '../../core/api/saved-meals.service';
import { isValidDateString, localDateString } from '../../shared/format/date';
import { DaNumberPipe } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';
import { type Amount, AmountPicker } from '../../shared/ui/amount-picker';
import { ReviewDraftService, parsePickTarget } from '../log/review-draft';
import { BackButton } from '../../shared/ui/back-button';
import { Icon } from '../../shared/ui/icon';
import { SourceInfo } from '../../shared/ui/source-info';
import { PlaceService } from '../../core/api/places.service';
import { ProfileService } from '../../core/api/profile.service';

export const SEARCH_DEBOUNCE_MS = 250;

/**
 * Manual search (SPEC.md F6): live search in our own database only (FCDB + cached OFF),
 * favourites and recent foods when the field is empty (F8), then pick an amount and save.
 * Pick mode (?pick=<row>|new, from the review screen): "Vælg" hands the food and amount back to
 * the review instead of saving.
 */
@Component({
  selector: 'app-search',
  imports: [FormsModule, RouterLink, DaNumberPipe, AmountPicker, BackButton, Icon, SourceInfo],
  template: `
    <main class="page">
      <header class="flex items-center gap-3">
        @if (selected()) {
          <button
            type="button"
            class="icon-btn"
            (click)="selected.set(null)"
            [attr.aria-label]="t.search.back"
          >
            <app-icon name="chevronLeft" />
          </button>
        } @else if (pickMode()) {
          <a
            class="icon-btn"
            routerLink="/log"
            [queryParams]="logParams()"
            (click)="cancelPick()"
            [attr.aria-label]="t.search.back"
            ><app-icon name="chevronLeft"
          /></a>
        } @else {
          <app-back-button link="/" [queryParams]="backParams()" [label]="t.search.back" />
        }
        <h1 class="title">{{ t.search.title }}</h1>
      </header>

      @if (error()) {
        <p class="alert" role="alert">{{ error() }}</p>
      }

      @if (selected(); as f) {
        <section class="card flex flex-col gap-4" aria-labelledby="food-name">
          <div class="flex items-start justify-between gap-3">
            <div>
              <h2 id="food-name" class="heading">{{ f.name }}</h2>
              <p class="muted flex flex-wrap items-center text-sm">
                <span
                  >{{ sourceLabel(f.source) }} · {{ f.per100g.kcal | daNumber }} kcal
                  {{ t.search.per100 }}</span
                >
                @if (sourcesOn()) {
                  <app-source-info [foodId]="f.id" [name]="f.name" />
                }
              </p>
            </div>
            <button
              type="button"
              class="btn-secondary min-h-11 w-11 shrink-0 px-0 text-lg"
              [attr.aria-pressed]="isFav(f.id)"
              [attr.aria-label]="isFav(f.id) ? t.search.removeFavorite : t.search.addFavorite"
              (click)="toggleFavorite(f)"
            >
              {{ isFav(f.id) ? '★' : '☆' }}
            </button>
          </div>
          <app-amount-picker
            [per100g]="f.per100g"
            [portionUnits]="f.portionUnits"
            (amountChange)="amount.set($event)"
          />
          @if (pickMode()) {
            <p class="muted text-sm">{{ t.search.pickHint }}</p>
            <button type="button" class="btn-primary" [disabled]="!amount()" (click)="pickFood(f)">
              {{ t.search.pick }}
            </button>
          } @else {
            <div>
              <label class="label" for="meal">{{ t.search.meal }}</label>
              <select id="meal" name="meal" class="input" [(ngModel)]="meal">
                @for (m of meals; track m) {
                  <option [value]="m">{{ t.diary.meals[m] }}</option>
                }
              </select>
            </div>
            <button
              type="button"
              class="btn-primary"
              [disabled]="!amount() || busy()"
              (click)="save(f)"
            >
              {{ busy() ? t.common.loading : t.search.save }}
            </button>
          }
        </section>
      } @else {
        <div class="relative">
          <label class="sr-only" for="q">{{ t.search.label }}</label>
          <app-icon
            name="search"
            [size]="20"
            class="muted pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2"
          />
          <input
            #q
            id="q"
            class="input pl-11"
            type="search"
            autocomplete="off"
            enterkeyhint="search"
            [placeholder]="t.search.placeholder"
            [ngModel]="query()"
            (ngModelChange)="onQuery($event)"
          />
        </div>
        <p class="sr-only" aria-live="polite">
          {{ searching() ? t.search.searching : resultsStatus() }}
        </p>

        @if (query().trim()) {
          <ul
            class="card divide-y divide-[var(--color-line)] overflow-hidden p-0"
            data-testid="results"
          >
            @for (item of results(); track item.id) {
              <li>
                <button
                  type="button"
                  class="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-[var(--color-line)]/30"
                  (click)="choose(item)"
                >
                  <span>
                    <span class="block">{{ item.name }}</span>
                    <span class="muted block text-xs">
                      {{ sourceLabel(item.source) }}
                      @if (!complete(item)) {
                        · {{ t.search.incomplete }}
                      }
                    </span>
                  </span>
                  <span class="shrink-0 text-right text-sm"
                    >{{ item.per100g.kcal | daNumber }} kcal<span class="muted block text-xs">{{
                      t.search.per100
                    }}</span></span
                  >
                </button>
              </li>
            } @empty {
              @if (!searching()) {
                <li class="muted px-4 py-3">{{ t.search.noResults }}</li>
              }
            }
          </ul>
          <!-- Open Food Facts only on a button press, never while typing (OFF rules, F6). -->
          @if (offResults(); as off) {
            <section aria-labelledby="off-title" data-testid="off-results">
              <h2 id="off-title" class="muted mb-2 px-1 text-sm font-semibold">
                {{ t.search.offResults }}
              </h2>
              <ul class="card divide-y divide-[var(--color-line)] overflow-hidden p-0">
                @for (item of off; track item.id) {
                  <li>
                    <button
                      type="button"
                      class="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-[var(--color-line)]/30"
                      (click)="choose(item)"
                    >
                      <span>
                        <span class="block">{{ item.name }}</span>
                        <span class="muted block text-xs">
                          {{ item.brand ? item.brand + ' · ' : '' }}{{ sourceLabel(item.source) }}
                          @if (!complete(item)) {
                            · {{ t.search.incomplete }}
                          }
                        </span>
                      </span>
                      <span class="shrink-0 text-right text-sm"
                        >{{ item.per100g.kcal | daNumber }} kcal<span class="muted block text-xs">{{
                          t.search.per100
                        }}</span></span
                      >
                    </button>
                  </li>
                } @empty {
                  <li class="muted px-4 py-3">{{ t.search.offNone }}</li>
                }
              </ul>
              <p class="muted mt-1 text-xs">{{ t.search.offAttribution }}</p>
            </section>
          } @else if (query().trim().length >= 2 && !searching()) {
            <button
              type="button"
              class="btn-secondary w-full"
              [disabled]="offSearching()"
              (click)="searchOff()"
              data-testid="off-search"
            >
              {{ offSearching() ? t.search.offSearching : t.search.offSearch }}
            </button>
          }
        } @else if (listsLoading()) {
          <div
            class="flex flex-col gap-3"
            role="status"
            aria-busy="true"
            [attr.aria-label]="t.search.loadingLists"
          >
            <div class="card h-24 animate-pulse"></div>
            <div class="card h-40 animate-pulse"></div>
          </div>
        } @else {
          @if (listsError()) {
            <button type="button" class="btn-secondary" (click)="loadLists()">
              {{ t.common.retry }}
            </button>
          }
          @if (notice()) {
            <p class="card py-3 text-sm" data-testid="notice">{{ notice() }}</p>
          }
          @if (!pickMode()) {
            <section aria-labelledby="saved-title" data-testid="saved-meals">
              <div class="mb-2 flex items-center justify-between gap-2 px-1">
                <h2 id="saved-title" class="muted text-sm font-semibold">
                  {{ t.savedMeals.title }}
                </h2>
                @if (recipesOn()) {
                  <a
                    class="btn-quiet min-h-11 text-sm"
                    routerLink="/opskrift"
                    data-testid="add-recipe"
                    ><app-icon name="utensils" [size]="16" />{{ t.recipes.entry }}</a
                  >
                }
              </div>
              @if (savedMeals().length) {
                <ul class="card divide-y divide-[var(--color-line)] overflow-hidden p-0">
                  @for (m of savedMeals(); track m.id) {
                    <li class="flex items-center gap-2 px-4 py-2">
                      <span class="min-w-0 flex-1">
                        <span class="block truncate">{{ m.name }}</span>
                        <span class="muted block text-xs"
                          >{{ t.savedMeals.items(m.items.length) }} ·
                          {{ m.totals.kcal | daNumber }} kcal</span
                        >
                      </span>
                      <button
                        type="button"
                        class="btn-primary min-h-11 w-auto shrink-0 px-3 text-sm"
                        [disabled]="busy()"
                        [attr.aria-label]="t.savedMeals.logLabel(m.name, t.diary.meals[meal])"
                        (click)="logSavedMeal(m)"
                      >
                        {{ t.savedMeals.log(t.diary.meals[meal]) }}
                      </button>
                      <button
                        type="button"
                        class="btn-secondary min-h-11 w-auto shrink-0 px-3 text-sm"
                        [disabled]="busy()"
                        [attr.aria-label]="t.savedMeals.deleteLabel(m.name)"
                        (click)="deleteSavedMeal(m)"
                      >
                        {{ t.savedMeals.delete }}
                      </button>
                    </li>
                  }
                </ul>
              } @else {
                <p class="muted text-sm">{{ t.savedMeals.empty }}</p>
              }
            </section>
          }
          @if (favorites().length) {
            <section aria-labelledby="fav-title">
              <h2 id="fav-title" class="muted mb-2 px-1 text-sm font-semibold">
                {{ t.search.favorites }}
              </h2>
              <ul class="card divide-y divide-[var(--color-line)] overflow-hidden p-0">
                @for (item of favorites(); track item.id) {
                  <li>
                    <button
                      type="button"
                      class="min-h-12 w-full px-4 py-2 text-left hover:bg-[var(--color-line)]/30"
                      (click)="choose(item)"
                    >
                      ★ {{ item.name }}
                    </button>
                  </li>
                }
              </ul>
            </section>
          }
          @if (canteenOn() && places.places().length) {
            <div class="flex flex-col gap-1 px-1">
              <label class="label" for="recent-place">{{ t.canteen.recentFilter }}</label>
              <select
                id="recent-place"
                class="input"
                data-testid="recent-place"
                [ngModel]="places.activeId() ?? ''"
                (ngModelChange)="choosePlace($event)"
              >
                <option value="">{{ t.canteen.allPlaces }}</option>
                @for (p of places.places(); track p.id) {
                  <option [value]="p.id">{{ p.name }}</option>
                }
              </select>
            </div>
          }
          @if (recentAtPlace().length) {
            <section aria-labelledby="recent-place-title" data-testid="recent-at-place">
              <h2 id="recent-place-title" class="muted mb-2 px-1 text-sm font-semibold">
                {{ t.canteen.recentAt(places.active()?.name ?? '') }}
              </h2>
              <ul class="card divide-y divide-[var(--color-line)] overflow-hidden p-0">
                @for (item of recentAtPlace(); track item.id) {
                  <li>
                    <button
                      type="button"
                      class="min-h-12 w-full px-4 py-2 text-left hover:bg-[var(--color-line)]/30"
                      (click)="choose(item)"
                    >
                      {{ item.name }}
                    </button>
                  </li>
                }
              </ul>
            </section>
          }
          @if (recent().length) {
            <section aria-labelledby="recent-title">
              <h2 id="recent-title" class="muted mb-2 px-1 text-sm font-semibold">
                {{ t.search.recent }}
              </h2>
              <ul class="card divide-y divide-[var(--color-line)] overflow-hidden p-0">
                @for (item of recent(); track item.id) {
                  <li>
                    <button
                      type="button"
                      class="min-h-12 w-full px-4 py-2 text-left hover:bg-[var(--color-line)]/30"
                      (click)="choose(item)"
                    >
                      {{ item.name }}
                    </button>
                  </li>
                }
              </ul>
            </section>
          }
          @if (!favorites().length && !recent().length && !recentAtPlace().length) {
            <p class="muted">{{ t.search.emptyHint }}</p>
            <p class="muted text-sm">{{ t.search.emptyListsHint }}</p>
          } @else if (!favorites().length) {
            <p class="muted text-sm">{{ t.search.noFavorites }}</p>
          }
        }
      }
    </main>
  `,
})
export class Search {
  private readonly foods = inject(FoodService);
  private readonly diary = inject(DiaryService);
  private readonly router = inject(Router);
  private readonly profiles = inject(ProfileService);
  /** Beta "sources": ⓘ on the chosen food. */
  protected readonly sourcesOn = computed(() => hasBetaFeature(this.profiles.profile(), 'sources'));
  /** Beta "recipes": "Tilføj opskrift" next to the saved meals. */
  protected readonly recipesOn = computed(() => hasBetaFeature(this.profiles.profile(), 'recipes'));
  private readonly drafts = inject(ReviewDraftService);

  readonly dato = input<string | undefined>();
  readonly maaltid = input<string | undefined>();
  /** Review row key or 'new' (pick mode). */
  readonly pick = input<string | undefined>();

  protected readonly t = da;
  protected readonly meals = MEAL_ORDER;
  protected meal: Meal = mealForTime(new Date());

  protected readonly query = signal('');
  protected readonly results = signal<FoodSummary[]>([]);
  protected readonly searching = signal(false);
  protected readonly favorites = signal<FoodSummary[]>([]);
  protected readonly recent = signal<FoodSummary[]>([]);
  /** Beta "canteen": the foods logged at the active place, shown before the rest. */
  protected readonly recentAtPlace = signal<FoodSummary[]>([]);
  protected readonly places = inject(PlaceService);
  protected readonly canteenOn = computed(() => hasBetaFeature(this.profiles.profile(), 'canteen'));
  protected readonly selected = signal<FoodDetail | null>(null);
  protected readonly amount = signal<Amount | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly offResults = signal<FoodSummary[] | null>(null);
  protected readonly offSearching = signal(false);
  protected readonly savedMeals = signal<SavedMeal[]>([]);
  protected readonly listsLoading = signal(true);
  protected readonly listsError = signal(false);
  protected readonly notice = signal<string | null>(null);
  private readonly savedMealsApi = inject(SavedMealsService);
  private readonly barcodes = inject(BarcodeService);

  private readonly date = computed(() => {
    const d = this.dato();
    return isValidDateString(d) ? d : localDateString();
  });
  private readonly pickTarget = computed(() => parsePickTarget(this.pick()));
  /** Only with a kept review; after a page reload the search saves as usual. */
  protected readonly pickMode = computed(
    () => this.pickTarget() !== null && this.drafts.draft() !== null,
  );
  protected readonly logParams = computed(() => {
    const m = MealSchema.safeParse(this.maaltid());
    return { dato: this.date(), ...(m.success ? { maaltid: m.data } : {}) };
  });
  protected readonly backParams = computed(() =>
    this.date() === localDateString() ? {} : { dato: this.date() },
  );
  protected readonly resultsStatus = computed(() =>
    this.query().trim() ? `${this.results().length} resultater` : '',
  );

  private readonly qInput = viewChild<ElementRef<HTMLInputElement>>('q');
  private timer: ReturnType<typeof setTimeout> | undefined;
  private requestId = 0;

  constructor() {
    effect(() => {
      const m = MealSchema.safeParse(this.maaltid());
      if (m.success) this.meal = m.data;
    });
    void this.loadLists();
    afterNextRender(() => this.qInput()?.nativeElement.focus());
  }

  /** Beta "canteen": with an active place, its foods come first. */
  private async loadRecent() {
    if (!this.canteenOn()) return this.foods.recent();
    // The place list only adds the filter; "Seneste" still works if it fails.
    if (!this.places.loaded()) await this.places.load().catch(() => undefined);
    return this.foods.recent(this.places.activeId());
  }

  private setRecent(r: { items: FoodSummary[]; fromPlace: number }): void {
    this.recentAtPlace.set(r.items.slice(0, r.fromPlace));
    this.recent.set(r.items.slice(r.fromPlace));
  }

  protected async choosePlace(id: string): Promise<void> {
    this.places.activeId.set(id || null);
    try {
      this.setRecent(await this.foods.recent(this.places.activeId()));
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }

  protected async loadLists(): Promise<void> {
    this.listsLoading.set(true);
    this.listsError.set(false);
    this.error.set(null);
    try {
      const [favorites, recent, saved] = await Promise.all([
        this.foods.favorites(),
        this.loadRecent(),
        this.savedMealsApi.list(),
      ]);
      this.favorites.set(favorites);
      this.setRecent(recent);
      this.savedMeals.set(saved);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
      this.listsError.set(true);
    } finally {
      this.listsLoading.set(false);
    }
  }

  /** One tap: logs the saved meal into the chosen meal; nutrition is computed on the server. */
  protected async logSavedMeal(m: SavedMeal): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.savedMealsApi.log(m.id, this.date(), this.meal);
      await this.router.navigate(['/'], { queryParams: this.backParams() });
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async deleteSavedMeal(m: SavedMeal): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.savedMealsApi.remove(m.id);
      this.savedMeals.update((list) => list.filter((x) => x.id !== m.id));
      this.notice.set(da.savedMeals.deleted);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** "Søg også i Open Food Facts": one request per press; results are cached on the server. */
  protected async searchOff(): Promise<void> {
    const q = this.query().trim();
    if (q.length < 2 || this.offSearching()) return;
    this.offSearching.set(true);
    this.error.set(null);
    try {
      const items = await this.barcodes.searchOff(q);
      if (this.query().trim() === q) this.offResults.set(items);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.offSearching.set(false);
    }
  }

  protected onQuery(q: string): void {
    this.query.set(q);
    this.offResults.set(null);
    clearTimeout(this.timer);
    if (!q.trim()) {
      this.results.set([]);
      this.searching.set(false);
      return;
    }
    this.searching.set(true);
    this.timer = setTimeout(() => void this.runSearch(q.trim()), SEARCH_DEBOUNCE_MS);
  }

  private async runSearch(q: string): Promise<void> {
    const id = ++this.requestId;
    try {
      const items = await this.foods.search(q);
      if (id === this.requestId) this.results.set(items);
    } catch (err) {
      if (id === this.requestId) this.error.set(apiErrorMessage(err));
    } finally {
      if (id === this.requestId) this.searching.set(false);
    }
  }

  protected complete(item: FoodSummary): boolean {
    return hasCompleteNutrition(item.per100g);
  }

  protected sourceLabel(source: FoodSummary['source']): string {
    return da.search.source[source];
  }

  protected isFav(id: string): boolean {
    return this.favorites().some((f) => f.id === id);
  }

  protected async choose(item: FoodSummary): Promise<void> {
    this.error.set(null);
    if (!this.complete(item)) {
      this.error.set('Varen har ufuldstændige næringsdata. Vælg en anden vare.');
      return;
    }
    try {
      this.amount.set(null);
      this.selected.set(await this.foods.detail(item.id));
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }

  protected async toggleFavorite(f: FoodDetail): Promise<void> {
    const next = !this.isFav(f.id);
    try {
      await this.foods.setFavorite(f.id, next);
      this.favorites.set(await this.foods.favorites());
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }

  protected cancelPick(): void {
    this.drafts.cancelPick();
  }

  /** Pick mode: back to the review with this food; nutrition is computed like other rows. */
  protected async pickFood(f: FoodDetail): Promise<void> {
    const amount = this.amount();
    const target = this.pickTarget();
    if (!amount || target === null) return;
    const per100g = {
      kcal: f.per100g.kcal ?? 0,
      protein: f.per100g.protein ?? 0,
      carbs: f.per100g.carbs ?? 0,
      fat: f.per100g.fat ?? 0,
    };
    this.drafts.completePick({
      target,
      candidate: {
        foodId: f.id,
        name: f.name,
        source: f.source,
        score: 1,
        per100g,
        computed: nutritionForGrams(per100g, amount.grams),
        category: f.category,
      },
      amount,
      units: f.portionUnits,
    });
    await this.router.navigate(['/log'], { queryParams: this.logParams() });
  }

  protected async save(f: FoodDetail): Promise<void> {
    const amount = this.amount();
    if (!amount) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.diary.add({
        date: this.date(),
        meal: this.meal,
        items: [{ foodId: f.id, ...amount, logSource: 'search' }],
      });
      await this.router.navigate(['/'], { queryParams: this.backParams() });
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
