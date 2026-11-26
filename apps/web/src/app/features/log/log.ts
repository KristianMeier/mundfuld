import {
  Component,
  type ElementRef,
  type OnDestroy,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  type Meal,
  Meal as MealSchema,
  PARSE_TEXT_MAX,
  type ParseResult,
  mealForTime,
} from '@mundfuld/shared';
import { apiErrorMessage } from '../../core/api/diary.service';
import { LogService, localTimeString } from '../../core/api/log.service';
import { isValidDateString, localDateString } from '../../shared/format/date';
import { da } from '../../shared/i18n/da';
import { Review } from './review';

type Mode = 'voice' | 'photo' | 'photoVoice' | 'text';
const MODES: { id: Mode; enabled: boolean }[] = [
  { id: 'voice', enabled: false },
  { id: 'photo', enabled: false },
  { id: 'photoVoice', enabled: false },
  { id: 'text', enabled: true },
];

/** When the staged progress messages change while Claude works (SPEC.md F4 "Fælles"). */
export const STEP_DELAYS_MS = { matching: 1500, almost: 5000 } as const;

/**
 * AI logging (SPEC.md F4). M4: only "Skriv" works; voice and photo come in M5/M6.
 * The result is shown on the review screen (F5); nothing is saved before "Gem i dagbogen".
 */
@Component({
  selector: 'app-log',
  imports: [FormsModule, RouterLink, Review],
  template: `
    <main class="page pb-10">
      <header class="flex items-center gap-3">
        <a
          class="link inline-flex min-h-11 items-center"
          routerLink="/"
          [queryParams]="backParams()"
          >← {{ t.log.back }}</a
        >
        <h1 class="text-xl font-bold tracking-tight">
          {{ result() ? t.review.title : t.log.title }}
        </h1>
      </header>

      @if (result(); as r) {
        <app-review [result]="r" [date]="date()" [initialMeal]="meal()" (retry)="tryAgain()" />
      } @else {
        <div role="tablist" [attr.aria-label]="t.log.modes" class="grid grid-cols-4 gap-2">
          @for (m of modes; track m.id) {
            <button
              type="button"
              role="tab"
              class="flex min-h-14 flex-col items-center justify-center rounded-xl border px-1 text-sm font-semibold"
              [class]="
                mode() === m.id
                  ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/30'
                  : 'border-[var(--color-line)] opacity-70'
              "
              [attr.aria-selected]="mode() === m.id"
              [attr.aria-disabled]="!m.enabled"
              [attr.aria-controls]="'panel-' + m.id"
              (click)="m.enabled && mode.set(m.id)"
            >
              <span>{{ t.log.tabs[m.id] }}</span>
              @if (!m.enabled) {
                <span class="muted text-xs font-normal">{{ t.log.comingSoon }}</span>
              }
            </button>
          }
        </div>

        <form
          id="panel-text"
          role="tabpanel"
          class="flex flex-col gap-3"
          (ngSubmit)="submit()"
          novalidate
        >
          <label class="label" for="log-text">{{ t.log.textLabel }}</label>
          <textarea
            #textarea
            id="log-text"
            name="text"
            class="input min-h-32 py-2"
            rows="4"
            [placeholder]="t.log.textPlaceholder"
            [ngModel]="text()"
            (ngModelChange)="text.set($event)"
            [disabled]="busy()"
            [attr.aria-invalid]="!!inputError()"
            aria-describedby="log-text-hint"
          ></textarea>
          <p id="log-text-hint" class="muted text-sm">{{ t.log.textHint }}</p>
          @if (inputError()) {
            <p class="field-error">{{ inputError() }}</p>
          }
          <button type="submit" class="btn-primary" [disabled]="busy()">
            {{ busy() ? t.common.loading : t.log.submit }}
          </button>
        </form>

        <p class="text-center font-semibold" role="status" aria-live="polite" data-testid="step">
          {{ step() }}
        </p>
        @if (busy()) {
          <div class="flex flex-col gap-2" aria-hidden="true">
            <div class="card h-16 animate-pulse"></div>
            <div class="card h-16 animate-pulse"></div>
          </div>
        }

        @if (error()) {
          <div class="alert flex flex-col gap-3" role="alert">
            <p>{{ error() }}</p>
            <div class="flex flex-wrap gap-4">
              <button type="button" class="link min-h-11" (click)="submit()">
                {{ t.review.tryAgain }}
              </button>
              <a
                class="link inline-flex min-h-11 items-center"
                routerLink="/search"
                [queryParams]="{ dato: date(), maaltid: meal() }"
                >{{ t.review.searchManually }}</a
              >
            </div>
          </div>
        }
      }
    </main>
  `,
})
export class Log implements OnDestroy {
  private readonly log = inject(LogService);

  /** Query params ?dato=YYYY-MM-DD&maaltid=lunch (bound by the router). */
  readonly dato = input<string | undefined>();
  readonly maaltid = input<string | undefined>();

  protected readonly t = da;
  protected readonly modes = MODES;
  protected readonly mode = signal<Mode>('text');
  protected readonly text = signal('');
  protected readonly busy = signal(false);
  protected readonly step = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly inputError = signal<string | null>(null);
  protected readonly result = signal<ParseResult | null>(null);

  protected readonly date = computed(() => {
    const d = this.dato();
    return isValidDateString(d) ? d : localDateString();
  });
  private readonly chosenMeal = computed<Meal | undefined>(() => {
    const m = MealSchema.safeParse(this.maaltid());
    return m.success ? m.data : undefined;
  });
  protected readonly meal = computed<Meal>(() => this.chosenMeal() ?? mealForTime(new Date()));
  protected readonly backParams = computed(() =>
    this.date() === localDateString() ? {} : { dato: this.date() },
  );

  private readonly textarea = viewChild<ElementRef<HTMLTextAreaElement>>('textarea');
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    afterNextRender(() => this.textarea()?.nativeElement.focus());
  }

  ngOnDestroy(): void {
    this.clearTimers();
  }

  private clearTimers(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    const text = this.text().trim();
    this.error.set(null);
    if (!text) return this.inputError.set(da.log.empty);
    if (text.length > PARSE_TEXT_MAX) return this.inputError.set(da.log.tooLong);
    this.inputError.set(null);

    this.busy.set(true);
    this.step.set(da.log.steps.understanding);
    this.timers.push(
      setTimeout(() => this.step.set(da.log.steps.matching), STEP_DELAYS_MS.matching),
      setTimeout(() => this.step.set(da.log.steps.almost), STEP_DELAYS_MS.almost),
    );
    try {
      const meal = this.chosenMeal();
      const result = await this.log.parseText({
        text,
        localTime: localTimeString(),
        ...(meal ? { meal } : {}),
      });
      this.result.set(result);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.clearTimers();
      this.step.set('');
      this.busy.set(false);
    }
  }

  protected tryAgain(): void {
    this.result.set(null);
    afterNextRenderFocus(this.textarea);
  }
}

function afterNextRenderFocus(
  ref: () => ElementRef<HTMLTextAreaElement> | undefined,
  attempts = 5,
): void {
  // The textarea is re-created when leaving the review; focus it once it exists.
  setTimeout(() => {
    const el = ref()?.nativeElement;
    if (el) el.focus();
    else if (attempts > 0) afterNextRenderFocus(ref, attempts - 1);
  });
}
