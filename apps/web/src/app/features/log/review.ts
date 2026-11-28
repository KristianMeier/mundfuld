import {
  Component,
  ElementRef,
  type OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  type FoodCandidate,
  MEAL_ORDER,
  type Meal,
  type ParseItem,
  type ParseResult,
  type Per100g,
  type RefineResult,
  type SkippedItem,
  hasBetaFeature,
  nutritionForGrams,
  sumMacros,
} from '@mundfuld/shared';
import {
  DiaryService,
  FoodService,
  apiErrorCode,
  apiErrorMessage,
} from '../../core/api/diary.service';
import { OfflineQueueService } from '../../core/offline/offline-queue.service';
import { LogService, localTimeString } from '../../core/api/log.service';
import { PlaceService } from '../../core/api/places.service';
import { addDays, formatDayDa, localDateString } from '../../shared/format/date';
import { DaNumberPipe, formatDa } from '../../shared/format/number';
import { unitCountText } from '../../shared/format/units';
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
import { RefinePanel, type RefineSubmit } from './refine-panel';

/** How long a row changed by a correction stays highlighted. */
export const REFINE_HIGHLIGHT_MS = 6000;

/** A parse item as a review row. */
export function rowFromItem(item: ParseItem, key: number): ReviewRow {
  return {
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
    ...(item.dateOffset !== undefined ? { dateOffset: item.dateOffset } : {}),
    ...(item.meal !== undefined ? { meal: item.meal } : {}),
  };
}

/** Beta "multiMeal": days the user can move a group to (today … 7 days back). */
export const DAY_OPTIONS = [0, -1, -2, -3, -4, -5, -6, -7] as const;

/** A group header on the review screen (beta "multiMeal"). */
export type ReviewGroup = { id: string; offset: number; meal: Meal; label: string };

/**
 * Beta "multiMeal": the rows in display order (oldest day first, then meal order) with a
 * header before the first row of each day/meal. Rows without a time of their own use the
 * chosen date (offset 0) and meal.
 */
export function groupRows(
  rows: ReviewRow[],
  fallbackMeal: Meal,
  dayLabel: (offset: number) => string,
): { row: ReviewRow; header: ReviewGroup | null }[] {
  const when = (r: ReviewRow) => ({ offset: r.dateOffset ?? 0, meal: r.meal ?? fallbackMeal });
  const sorted = rows
    .map((row, i) => ({ row, i, w: when(row) }))
    .sort(
      (a, b) =>
        a.w.offset - b.w.offset ||
        MEAL_ORDER.indexOf(a.w.meal) - MEAL_ORDER.indexOf(b.w.meal) ||
        a.i - b.i,
    );
  let last = '';
  return sorted.map(({ row, w }) => {
    const id = `${-w.offset}-${w.meal}`;
    const header =
      id === last
        ? null
        : {
            id,
            offset: w.offset,
            meal: w.meal,
            label: da.multiMeal.groupTitle(dayLabel(w.offset), da.diary.meals[w.meal]),
          };
    last = id;
    return { row, header };
  });
}

/**
 * Applies a refine edit list (beta "refine") to the rows it was made for. `index` refers to
 * `sent` (the rows as sent); rows keep their keys, added rows get new ones. Returns the new
 * rows, the changed keys and the names of removed rows.
 */
export function applyRefine(
  sent: ReviewRow[],
  result: RefineResult,
  nextKey: number,
): {
  rows: ReviewRow[];
  nextKey: number;
  changed: Map<number, 'added' | 'updated' | 'replaced'>;
  removed: string[];
} {
  let rows = sent.map((r) => ({ ...r }));
  const changed = new Map<number, 'added' | 'updated' | 'replaced'>();
  const removed: string[] = [];
  const keyAt = (i: number) => sent[i]?.key;
  for (const c of result.changes) {
    if (c.op === 'add_item') {
      rows.push(rowFromItem(c.item, nextKey));
      changed.set(nextKey, 'added');
      nextKey += 1;
      continue;
    }
    const key = keyAt(c.index);
    if (key === undefined) continue;
    if (c.op === 'remove_item') {
      const row = rows.find((r) => r.key === key);
      if (row) removed.push(row.candidate?.name ?? row.aiName);
      rows = rows.filter((r) => r.key !== key);
      changed.delete(key);
    } else if (c.op === 'replace_item') {
      rows = rows.map((r) =>
        r.key === key
          ? {
              ...rowFromItem(c.item, key),
              ...(r.dateOffset !== undefined ? { dateOffset: r.dateOffset } : {}),
              ...(r.meal !== undefined ? { meal: r.meal } : {}),
            }
          : r,
      );
      changed.set(key, 'replaced');
    } else {
      rows = rows.map((r) =>
        r.key === key
          ? {
              ...r,
              amount: {
                grams: c.quantity.grams,
                unit: c.quantity.unit ?? null,
                unitCount: c.quantity.unitCount ?? null,
              },
              open: 'none',
            }
          : r,
      );
      changed.set(key, 'updated');
    }
  }
  return { rows, nextKey, changed, removed };
}

type Row = ReviewRow;

/** "2 skiver ≈ 90 g", "pålæg til 2 skiver ≈ 35 g" (leverpostej) or "90 g". */
export function amountLabel(a: Amount, category?: string | null): string {
  const grams = `${formatDa(a.grams, 1)} g`;
  if (!a.unit || !a.unitCount) return grams;
  return `${unitCountText(a.unitCount, a.unit, category)} ≈ ${grams}`;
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
  imports: [FormsModule, RouterLink, DaNumberPipe, AmountPicker, Icon, SourceInfo, RefinePanel],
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
      <div aria-live="polite" class="contents">
        @if (refineStatus().length) {
          <div class="notice flex flex-col gap-2" data-testid="refine-status">
            @for (line of refineStatus(); track $index) {
              <p>{{ line }}</p>
            }
            @if (undoState()) {
              <button
                type="button"
                class="btn-quiet -ml-3 self-start text-[15px]"
                data-role="refine-undo"
                (click)="undoRefine()"
              >
                <app-icon name="refresh" [size]="16" />{{ t.refine.undo }}
              </button>
            }
          </div>
        }
      </div>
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
          @for (entry of displayRows(); track entry.row.key) {
            @let row = entry.row;
            @if (entry.header; as h) {
              <li
                class="flex flex-wrap items-center gap-2 border-[var(--color-line)] bg-[var(--color-surface-sunken)] px-4 py-2 [&+&]:border-t"
                data-testid="review-group"
                [attr.data-group]="h.id"
              >
                <h3 class="min-w-0 flex-1 font-semibold" [id]="'group-' + h.id">{{ h.label }}</h3>
                <select
                  class="input w-auto py-1.5 text-sm"
                  data-role="group-day"
                  [attr.aria-label]="t.multiMeal.moveLabel(h.label) + ': ' + t.multiMeal.day"
                  (change)="moveGroup(h, $any($event.target).value, h.meal)"
                >
                  @for (o of dayOptions; track o) {
                    <option [value]="o" [selected]="o === h.offset">{{ dayLabel(o) }}</option>
                  }
                </select>
                <select
                  class="input w-auto py-1.5 text-sm"
                  data-role="group-meal"
                  [attr.aria-label]="t.multiMeal.moveLabel(h.label) + ': ' + t.review.meal"
                  (change)="moveGroup(h, h.offset, $any($event.target).value)"
                >
                  @for (m of meals; track m) {
                    <option [value]="m" [selected]="m === h.meal">{{ t.diary.meals[m] }}</option>
                  }
                </select>
              </li>
            }
            <li
              class="flex flex-col gap-1 border-[var(--color-line)] px-4 pt-3 pb-2 [&+&]:border-t"
              [style.background]="rowBackground(row)"
              [attr.data-review]="row.needsReview"
              [attr.data-key]="row.key"
              [attr.data-changed]="changed().get(row.key) ?? null"
            >
              @if (changed().get(row.key); as kind) {
                <p
                  class="self-start rounded-full bg-[var(--color-accent)]/15 px-2.5 py-0.5 text-[13px] font-semibold"
                >
                  {{ changedLabel(kind) }}
                </p>
              }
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
                <span class="muted" data-testid="amount">{{
                  label(row.amount, row.candidate?.category)
                }}</span>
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

        @if (refineOn()) {
          <app-refine-panel [busy]="refining()" (refine)="refineWith($event)" />
        }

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

        @if (!grouped()) {
          <div class="mt-1">
            <label class="label" for="review-meal">{{ t.review.meal }}</label>
            <select id="review-meal" class="input" [(ngModel)]="meal">
              @for (m of meals; track m) {
                <option [value]="m">{{ t.diary.meals[m] }}</option>
              }
            </select>
          </div>
        }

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
  private readonly offlineQueue = inject(OfflineQueueService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly profiles = inject(ProfileService);
  private readonly log = inject(LogService);
  private readonly places = inject(PlaceService);

  readonly result = input.required<ParseResult>();
  readonly date = input.required<string>();
  readonly initialMeal = input.required<Meal>();
  /** 'voice' when the items came from a recording (M5). */
  readonly logSource = input<AiLogSource>('text');
  /** Beta "canteen": the saved place the entries are logged at. */
  readonly placeId = input<string | null>(null);
  readonly retry = output<void>();

  protected readonly t = da;
  protected readonly meals = MEAL_ORDER;
  protected meal: Meal = 'breakfast';

  /** Beta "sources": ⓘ next to each row's numbers. */
  protected readonly sourcesOn = computed(() => hasBetaFeature(this.profiles.profile(), 'sources'));
  /** Beta "refine": correct the list with a sentence. */
  protected readonly refineOn = computed(() => hasBetaFeature(this.profiles.profile(), 'refine'));
  protected readonly refining = signal(false);
  /** Rows changed by the last correction (highlighted for a moment). */
  protected readonly changed = signal(new Map<number, 'added' | 'updated' | 'replaced'>());
  protected readonly refineStatus = signal<string[]>([]);
  /** The list before the last correction, for "Fortryd". */
  protected readonly undoState = signal<{ rows: Row[]; nextKey: number } | null>(null);
  private readonly refinePanel = viewChild(RefinePanel);
  private highlightTimer: ReturnType<typeof setTimeout> | undefined;
  protected readonly rows = signal<Row[]>([]);
  /** Beta "multiMeal": time words put items on other days/meals; the review groups them. */
  protected readonly multiMealOn = computed(() =>
    hasBetaFeature(this.profiles.profile(), 'multiMeal'),
  );
  protected readonly grouped = computed(
    () =>
      this.multiMealOn() &&
      this.rows().some((r) => r.dateOffset !== undefined || r.meal !== undefined),
  );
  protected readonly dayOptions = DAY_OPTIONS;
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
    this.rows.set(items.map((item, key) => rowFromItem(item, key)));
  }

  /** Rows in display order; with groups (beta "multiMeal") a header starts each day/meal. */
  protected displayRows(): { row: Row; header: ReviewGroup | null }[] {
    if (!this.grouped()) return this.rows().map((row) => ({ row, header: null }));
    return groupRows(this.rows(), this.meal, (o) => this.dayLabel(o));
  }

  /** "I dag"/"I går"/"For 3 dage siden"; offset 0 is the chosen date. */
  protected dayLabel(offset: number): string {
    if (offset === 0) {
      return this.date() === localDateString() ? da.multiMeal.today : formatDayDa(this.date());
    }
    return offset === -1 ? da.multiMeal.yesterday : da.multiMeal.daysAgo(-offset);
  }

  /** Moves every row of a group to another day and/or meal. */
  protected moveGroup(group: ReviewGroup, offset: number | string, meal: Meal): void {
    const to = Number(offset);
    this.rows.update((rows) =>
      rows.map((r) =>
        (r.dateOffset ?? 0) === group.offset && (r.meal ?? this.meal) === group.meal
          ? { ...r, dateOffset: to, meal }
          : r,
      ),
    );
  }

  /** The diary date of a row: offset 0 = the chosen date, otherwise days back from today. */
  private dateOf(row: Row): string {
    const offset = row.dateOffset ?? 0;
    return offset === 0 ? this.date() : addDays(localDateString(), offset);
  }

  protected rowBackground(row: Row): string | null {
    if (this.changed().has(row.key)) {
      return 'color-mix(in srgb, var(--color-accent) 10%, transparent)';
    }
    return row.needsReview ? 'color-mix(in srgb, var(--color-carbs) 8%, transparent)' : null;
  }

  protected changedLabel(kind: 'added' | 'updated' | 'replaced'): string {
    return { added: da.refine.added, updated: da.refine.updated, replaced: da.refine.replaced }[
      kind
    ];
  }

  /** Beta "refine": sends the current rows + the correction and applies the edit list. */
  protected async refineWith(submit: RefineSubmit): Promise<void> {
    if (this.refining()) return;
    const sent = this.rows();
    this.refining.set(true);
    this.error.set(null);
    try {
      const result = await this.log.refine({
        items: sent.map((r) => ({
          name: r.candidate?.name ?? r.aiName,
          grams: r.amount.grams,
          unit: r.amount.unit,
          unitCount: r.amount.unitCount,
          foodId: r.candidate?.foodId ?? null,
        })),
        correction: submit.text,
        localTime: localTimeString(),
        meal: this.meal,
        ...(submit.aiRequestId ? { aiRequestId: submit.aiRequestId } : {}),
      });
      const applied = applyRefine(sent, result, this.nextKey);
      const lines = [da.refine.changed(result.changes.length)];
      for (const name of applied.removed) lines.push(da.refine.removed(name));
      for (const s of result.skipped) lines.push(skippedLabel(s));
      if (result.note) lines.push(result.note);
      if (result.changes.length) {
        this.undoState.set({ rows: sent, nextKey: this.nextKey });
        this.rows.set(applied.rows);
        this.nextKey = applied.nextKey;
        this.highlight(applied.changed);
        this.refinePanel()?.clear();
      }
      this.refineStatus.set(lines);
    } catch (err) {
      this.refineStatus.set([apiErrorMessage(err)]);
    } finally {
      this.refining.set(false);
    }
  }

  protected undoRefine(): void {
    const before = this.undoState();
    if (!before) return;
    this.rows.set(before.rows);
    this.nextKey = before.nextKey;
    this.undoState.set(null);
    this.highlight(new Map());
    this.refineStatus.set([da.refine.undone]);
  }

  private highlight(changed: Map<number, 'added' | 'updated' | 'replaced'>): void {
    clearTimeout(this.highlightTimer);
    this.changed.set(changed);
    if (changed.size) {
      this.highlightTimer = setTimeout(() => this.changed.set(new Map()), REFINE_HIGHLIGHT_MS);
    }
  }

  protected label(a: Amount, category?: string | null): string {
    return amountLabel(a, category);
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
      ...(this.placeId() ? { placeId: this.placeId() as string } : {}),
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
        ...(this.placeId() ? { placeId: this.placeId() as string } : {}),
        items: items.map((r) => ({
          foodId: r.candidate.foodId,
          grams: r.amount.grams,
          unit: r.amount.unit,
          unitCount: r.amount.unitCount,
          logSource: this.logSource(),
          ...(this.grouped() ? { date: this.dateOf(r), meal: r.meal ?? this.meal } : {}),
        })),
      });
      this.drafts.clear();
      // Beta "offline": a review that came from the queue is done now.
      void this.offlineQueue.removeByAiRequestId(this.result().aiRequestId).catch(() => undefined);
      const placeId = this.placeId();
      if (placeId) this.places.markUsed(placeId);
      await this.router.navigate(['/'], {
        queryParams: this.date() === localDateString() ? {} : { dato: this.date() },
      });
    } catch (err) {
      if (apiErrorCode(err) === 'ALREADY_SAVED') {
        void this.offlineQueue
          .removeByAiRequestId(this.result().aiRequestId)
          .catch(() => undefined);
      }
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
