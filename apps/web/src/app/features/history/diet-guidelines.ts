import { Component, effect, inject, input, signal } from '@angular/core';
import {
  DIET_GUIDELINES,
  DIET_GUIDELINES_MIN_DAYS,
  DIET_GUIDELINES_NOT_COMPUTABLE_INFO,
  DIET_GUIDELINES_SOURCE,
  type DietGuidelineResult,
  type DietGuidelinesWeek as Week,
  guidelineShare,
} from '@mundfuld/shared';
import { apiErrorMessage } from '../../core/api/diary.service';
import { DietGuidelinesService } from '../../core/api/diet-guidelines.service';
import { parseLocalDate } from '../../shared/format/date';
import { formatDa } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';

const longDate = new Intl.DateTimeFormat('da-DK', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/**
 * Beta "dietGuidelines" (TODO 8.4): "Ugen og kostrådene" under Historik. One neutral bar per
 * guideline (always the accent colour, no red, no "fejlet"), a short explanation and a link to
 * the source. Nothing is shown below DIET_GUIDELINES_MIN_DAYS logged days. Wholegrain has no bar:
 * FCDB cannot tell how much wholegrain a food contains.
 */
@Component({
  selector: 'app-diet-guidelines',
  template: `
    <section
      class="card flex flex-col gap-4"
      aria-labelledby="diet-guidelines-h"
      data-testid="diet-guidelines"
    >
      <h2 id="diet-guidelines-h" class="heading">{{ t.title }}</h2>
      @if (data(); as w) {
        @if (!w.enough) {
          <div data-testid="diet-too-few">
            <p class="font-semibold">{{ t.tooFewDays }}</p>
            <p class="muted text-sm">{{ t.tooFewDaysHint(w.loggedDays, minDays) }}</p>
          </div>
        } @else {
          <p class="muted text-sm">{{ t.intro(w.loggedDays) }}</p>
          <ul class="flex flex-col gap-5">
            @for (g of w.guidelines; track g.key) {
              <li data-testid="diet-guideline" [attr.data-key]="g.key">
                <div class="flex items-baseline justify-between gap-3">
                  <h3 class="font-semibold">{{ t.names[g.key] }}</h3>
                  <span class="muted num text-right text-sm" data-role="amount">{{ line(g) }}</span>
                </div>
                <div
                  class="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[var(--color-line)]"
                  role="img"
                  [attr.aria-label]="t.names[g.key] + ': ' + line(g)"
                >
                  <div
                    class="h-full rounded-full bg-[var(--color-accent)]"
                    [style.width.%]="share(g) * 100"
                    data-testid="diet-bar"
                  ></div>
                </div>
                <p class="muted mt-1.5 text-sm">
                  {{ quote(g) }}
                  @if (t.notes[g.key]) {
                    {{ t.notes[g.key] }}
                  }
                  @if (g.key === 'vegetablesFruit' && w.vegetablesPerDay !== null) {
                    {{ t.vegetablesShare(fmt(w.vegetablesPerDay)) }}
                  }
                  <a
                    class="link"
                    [href]="url(g)"
                    target="_blank"
                    rel="noopener"
                    [attr.aria-label]="t.readMoreLabel(t.names[g.key])"
                    >{{ t.readMore }}</a
                  >
                </p>
              </li>
            }
            <li data-testid="diet-wholegrain">
              <h3 class="font-semibold">{{ t.names.wholegrain }}</h3>
              <p class="text-sm font-medium">{{ t.notComputable }}</p>
              <p class="muted text-sm">
                {{ wholegrain.quote }} {{ t.wholegrainNote }}
                <a
                  class="link"
                  [href]="wholegrain.sourceUrl"
                  target="_blank"
                  rel="noopener"
                  [attr.aria-label]="t.readMoreLabel(t.names.wholegrain)"
                  >{{ t.readMore }}</a
                >
              </p>
            </li>
          </ul>
          <div class="muted flex flex-col gap-1 text-sm">
            <p>{{ t.weekEstimate }}</p>
            <p>{{ t.dishes }}</p>
            @if (w.excluded.entries > 0) {
              <p data-testid="diet-excluded">{{ t.excluded(w.excluded.entries) }}</p>
            }
            <p>{{ t.disclaimer }}</p>
            <p>
              {{ t.source(retrieved) }}
              <a class="link" [href]="source.url" target="_blank" rel="noopener">{{
                t.sourceLink
              }}</a>
            </p>
          </div>
        }
      } @else if (error()) {
        <p class="alert" role="alert">{{ error() }}</p>
      } @else {
        <p class="muted" role="status">{{ t.loading }}</p>
      }
    </section>
  `,
})
export class DietGuidelines {
  private readonly api = inject(DietGuidelinesService);

  /** Monday of the week shown in Historik. */
  readonly monday = input.required<string>();

  protected readonly t = da.dietGuidelines;
  protected readonly minDays = DIET_GUIDELINES_MIN_DAYS;
  protected readonly wholegrain = DIET_GUIDELINES_NOT_COMPUTABLE_INFO.wholegrain;
  protected readonly source = DIET_GUIDELINES_SOURCE;
  protected readonly retrieved = longDate.format(parseLocalDate(DIET_GUIDELINES_SOURCE.retrieved));
  protected readonly data = signal<Week | null>(null);
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      void this.load(this.monday());
    });
  }

  private async load(monday: string): Promise<void> {
    this.data.set(null);
    this.error.set(null);
    try {
      const w = await this.api.week(monday);
      if (monday === this.monday()) this.data.set(w);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }

  protected line(g: DietGuidelineResult): string {
    return g.per === 'day'
      ? this.t.perDay(formatDa(g.value), formatDa(g.amount))
      : this.t.perWeek(formatDa(g.value), formatDa(g.amount));
  }

  protected share(g: DietGuidelineResult): number {
    return guidelineShare(g);
  }

  protected quote(g: DietGuidelineResult): string {
    return DIET_GUIDELINES[g.key].quote;
  }

  protected url(g: DietGuidelineResult): string {
    return DIET_GUIDELINES[g.key].sourceUrl;
  }

  protected fmt(n: number): string {
    return formatDa(n);
  }
}
