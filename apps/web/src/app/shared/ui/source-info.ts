import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { type FoodSourceInfo, type Per100g } from '@mundfuld/shared';
import { FoodService, apiErrorMessage } from '../../core/api/diary.service';
import { formatDa, formatNutrientGrams } from '../format/number';
import { da } from '../i18n/da';
import { Icon } from './icon';

const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'salt'] as const;
type Nutrient = (typeof NUTRIENTS)[number];

/** "237,5 kcal", "11,3 g" – or "Ikke oplyst i kilden" (never 0) when the source has no value. */
export function sourceValue(per100g: Per100g, key: Nutrient): string {
  const v = per100g[key];
  if (v === null) return da.sources.missing;
  return key === 'kcal' ? `${formatDa(v, 0)} kcal` : `${formatNutrientGrams(v)} g`;
}

/** "28. nov. 2026 kl. 14.05" in Danish. */
function fetchedLabel(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString('da-DK', { day: 'numeric', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' });
  return `${date} kl. ${time}`;
}

let nextId = 0;

/**
 * Beta "sources" (TODO 8.1): an ⓘ button that opens a source card inline (a disclosure, so it
 * works inside dialogs and lists alike). Enter/Space toggles, Escape closes and returns focus.
 * The card is fetched on first open from GET /api/foods/:id/source.
 */
@Component({
  selector: 'app-source-info',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <button
      #toggle
      type="button"
      class="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--color-ink-muted)] hover:text-[var(--color-accent)]"
      data-role="source-info"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="panelId"
      [attr.aria-label]="open() ? t.close : t.open(name())"
      (click)="setOpen(!open())"
    >
      <app-icon name="info" [size]="18" />
    </button>
    @if (open()) {
      <section
        [id]="panelId"
        class="basis-full rounded-[14px] border border-[var(--color-line)] bg-[var(--color-surface-sunken)] px-3 py-2.5 text-sm"
        role="region"
        [attr.aria-label]="t.title"
        data-testid="source-card"
        (keydown.escape)="setOpen(false); toggle.focus()"
      >
        @if (info(); as i) {
          @if (i.fcdb; as f) {
            <p class="font-semibold">{{ t.fcdbName(f.version) }}</p>
            <dl class="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
              <dt class="muted">{{ t.fcdbFoodId }}</dt>
              <dd class="num">{{ f.foodId }}</dd>
              <dt class="muted">{{ t.fcdbGroup }}</dt>
              <dd>{{ f.foodGroup ?? t.missing }}</dd>
            </dl>
            <a class="link mt-1 inline-block" [href]="f.doiUrl" target="_blank" rel="noopener">{{
              t.doi
            }}</a>
          } @else if (i.off; as o) {
            <p class="font-semibold">{{ t.offName }}</p>
            <dl class="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
              <dt class="muted">{{ t.offBarcode }}</dt>
              <dd class="num">{{ o.barcode }}</dd>
              @if (o.fetchedAt) {
                <dt class="muted">{{ t.offFetched }}</dt>
                <dd>{{ fetched(o.fetchedAt) }}</dd>
              }
            </dl>
            <a
              class="link mt-1 inline-block"
              [href]="o.productUrl"
              target="_blank"
              rel="noopener"
              >{{ t.offProduct }}</a
            >
            <p class="mt-1">{{ t.offVolunteers }}</p>
          } @else {
            <p class="font-semibold">{{ t.customName }}</p>
          }
          <p class="label mt-2">{{ t.per100 }}</p>
          <dl class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5" data-testid="source-values">
            @for (n of nutrients; track n) {
              <dt>{{ t.nutrients[n] }}</dt>
              <dd class="num text-right" [class.muted]="i.per100g[n] === null">
                {{ value(i.per100g, n) }}
              </dd>
            }
          </dl>
          @if (aiFound()) {
            <p class="mt-2" data-testid="source-ai">{{ t.aiFound }}</p>
          }
        } @else if (error()) {
          <p class="alert" role="alert">{{ error() }}</p>
        } @else {
          <p class="muted" aria-live="polite">{{ t.loading }}</p>
        }
      </section>
    }
  `,
})
export class SourceInfo {
  private readonly foods = inject(FoodService);

  readonly foodId = input.required<string>();
  /** The food's name, for the button's accessible name. */
  readonly name = input.required<string>();
  /** On the review screen: the AI found the food and amount, the numbers come from the source. */
  readonly aiFound = input(false);

  protected readonly t = da.sources;
  protected readonly nutrients = NUTRIENTS;
  protected readonly panelId = `source-card-${nextId++}`;
  protected readonly open = signal(false);
  protected readonly info = signal<FoodSourceInfo | null>(null);
  protected readonly error = signal<string | null>(null);

  protected value(p: Per100g, n: Nutrient): string {
    return sourceValue(p, n);
  }

  protected fetched(iso: string): string {
    return fetchedLabel(iso);
  }

  protected async setOpen(open: boolean): Promise<void> {
    this.open.set(open);
    const id = this.foodId();
    if (!open || this.info()?.foodId === id) return;
    this.info.set(null);
    this.error.set(null);
    try {
      const info = await this.foods.source(id);
      if (this.foodId() === id) this.info.set(info);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }
}
