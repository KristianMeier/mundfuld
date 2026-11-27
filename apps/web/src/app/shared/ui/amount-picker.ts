import { Component, computed, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { type Per100g, type PortionUnit, gramsFromUnit, nutritionForGrams } from '@mundfuld/shared';
import { DaNumberPipe, parseDaNumber } from '../format/number';
import { da } from '../i18n/da';

export type Amount = { grams: number; unit: string | null; unitCount: number | null };

/** Picks an amount in grams or in a household unit ("2 skiver ≈ 90 g") with a live preview. */
import { Icon } from './icon';
@Component({
  selector: 'app-amount-picker',
  imports: [FormsModule, DaNumberPipe, Icon],
  template: `
    <fieldset class="flex flex-col gap-3">
      <legend class="label">{{ t.search.amount }}</legend>
      <div class="grid grid-cols-[1fr_1.4fr] gap-3">
        <div>
          <label class="sr-only" [for]="id + '-count'">{{ t.search.count }}</label>
          <div
            class="flex h-12 items-center rounded-[14px] border border-[var(--color-line)] bg-[var(--color-surface-raised)] focus-within:border-[var(--color-accent)] focus-within:ring-4 focus-within:ring-[var(--color-accent)]/15"
            [style.border-color]="valid() ? null : 'var(--color-danger)'"
          >
            <button
              type="button"
              class="inline-flex h-full w-11 shrink-0 items-center justify-center text-[var(--color-accent)] transition hover:bg-[var(--color-surface-sunken)] active:scale-95"
              (click)="step(-1)"
              [attr.aria-label]="'Mindre'"
            >
              <app-icon name="minus" [size]="18" />
            </button>
            <input
              [id]="id + '-count'"
              class="num h-full w-full min-w-0 bg-transparent text-center text-base font-semibold text-[var(--color-ink)] outline-none"
              inputmode="decimal"
              [ngModel]="countText()"
              (ngModelChange)="countText.set($event)"
              [attr.aria-invalid]="!valid()"
            />
            <button
              type="button"
              class="inline-flex h-full w-11 shrink-0 items-center justify-center text-[var(--color-accent)] transition hover:bg-[var(--color-surface-sunken)] active:scale-95"
              (click)="step(1)"
              [attr.aria-label]="'Mere'"
            >
              <app-icon name="plus" [size]="18" />
            </button>
          </div>
        </div>
        <div>
          <label class="sr-only" [for]="id + '-unit'">{{ t.search.unit }}</label>
          <select
            [id]="id + '-unit'"
            class="input"
            [ngModel]="unit()"
            (ngModelChange)="changeUnit($event)"
          >
            <option value="g">{{ t.units.names['g'] }}</option>
            @for (u of portionUnits(); track u.unit) {
              <option [value]="u.unit">
                {{ unitLabel(u.unit) }} ({{ u.grams | daNumber: 1 }} g)
              </option>
            }
          </select>
        </div>
      </div>
      <p class="muted num text-sm" aria-live="polite" data-testid="amount-preview">
        @if (valid()) {
          @if (unit() !== 'g') {
            ≈ {{ grams() | daNumber: 1 }} g ·
          }
          {{ preview().kcal | daNumber }} kcal · {{ preview().protein | daNumber: 1 }} g protein
        } @else {
          {{ t.search.count }}?
        }
      </p>
    </fieldset>
  `,
})
export class AmountPicker {
  private static counter = 0;
  protected readonly id = `amount-${++AmountPicker.counter}`;
  protected readonly t = da;

  readonly portionUnits = input<PortionUnit[]>([]);
  readonly per100g = input.required<Per100g>();
  readonly initial = input<Amount | null>(null);
  readonly amountChange = output<Amount | null>();

  protected readonly unit = signal<string>('g');
  protected readonly countText = signal('100');

  private readonly count = computed(() => parseDaNumber(this.countText()));
  private readonly unitGrams = computed(
    () => this.portionUnits().find((u) => u.unit === this.unit())?.grams ?? null,
  );
  protected readonly grams = computed(() => {
    const c = this.count();
    if (c === null) return null;
    if (this.unit() === 'g') return c;
    const g = this.unitGrams();
    return g === null ? null : gramsFromUnit(c, g);
  });
  protected readonly valid = computed(() => {
    const g = this.grams();
    return g !== null && g > 0 && g <= 5000;
  });
  protected readonly preview = computed(() => nutritionForGrams(this.per100g(), this.grams() ?? 0));

  constructor() {
    // Initial value: an existing entry, else the food's first household unit, else 100 g.
    effect(() => {
      const init = this.initial();
      const units = this.portionUnits();
      if (init) {
        if (init.unit && init.unitCount && units.some((u) => u.unit === init.unit)) {
          this.unit.set(init.unit);
          this.countText.set(String(init.unitCount).replace('.', ','));
        } else {
          this.unit.set('g');
          this.countText.set(String(init.grams).replace('.', ','));
        }
      } else {
        const specific = units.find((u) => u.unit === 'skive' || u.unit === 'stk');
        this.unit.set(specific?.unit ?? 'g');
        this.countText.set(specific ? '1' : '100');
      }
    });
    effect(() => {
      const g = this.grams();
      this.amountChange.emit(
        this.valid() && g !== null
          ? {
              grams: g,
              unit: this.unit() === 'g' ? null : this.unit(),
              unitCount: this.unit() === 'g' ? null : this.count(),
            }
          : null,
      );
    });
  }

  protected unitLabel(u: string): string {
    return da.units.names[u] ?? u;
  }

  protected changeUnit(next: string): void {
    // Keep the same amount when switching between grams and a unit where possible.
    const g = this.grams();
    this.unit.set(next);
    if (g === null) return;
    if (next === 'g') this.countText.set(String(Math.round(g)));
    else {
      const per = this.portionUnits().find((u) => u.unit === next)?.grams;
      if (per)
        this.countText.set(String(Math.max(0.5, Math.round((g / per) * 2) / 2)).replace('.', ','));
    }
  }

  protected step(direction: 1 | -1): void {
    const c = this.count() ?? 0;
    const delta = this.unit() === 'g' ? 10 : 0.5;
    const next = Math.max(delta, Math.round((c + direction * delta) * 10) / 10);
    this.countText.set(String(next).replace('.', ','));
  }
}
