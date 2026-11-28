import {
  Component,
  type ElementRef,
  type OnDestroy,
  type OnInit,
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
  hasBetaFeature,
  mealForTime,
} from '@mundfuld/shared';
import { apiErrorCode, apiErrorMessage } from '../../core/api/diary.service';
import { LogService, localTimeString } from '../../core/api/log.service';
import { ProfileService } from '../../core/api/profile.service';
import { NetworkService } from '../../core/offline/network.service';
import { OfflineQueueService, isNetworkError } from '../../core/offline/offline-queue.service';
import { isValidDateString, localDateString } from '../../shared/format/date';
import { da } from '../../shared/i18n/da';
import { STEP_DELAYS_MS } from './log-steps';
import { Review } from './review';
import { PhotoLog } from './photo-log';
import { type AiLogSource, ReviewDraftService } from './review-draft';
import { VoiceLog, focusWhenReady } from './voice-log';
import { BackButton } from '../../shared/ui/back-button';
import { Icon } from '../../shared/ui/icon';

export { STEP_DELAYS_MS } from './log-steps';

type Mode = 'voice' | 'photo' | 'photoVoice' | 'text';
const MODES: { id: Mode; enabled: boolean }[] = [
  { id: 'voice', enabled: true },
  { id: 'photo', enabled: true },
  { id: 'photoVoice', enabled: true },
  { id: 'text', enabled: true },
];

/** The tab that produced a review of this source (draft resume). */
const MODE_FOR_SOURCE: Record<AiLogSource, Mode> = {
  text: 'text',
  voice: 'voice',
  photo: 'photo',
  photo_voice: 'photoVoice',
};

/**
 * AI logging (SPEC.md F4): "Tal" (M5), "Billede" and "Billede + tale" (M6) and "Skriv" (M4).
 * The result is shown on the review screen (F5); nothing is saved before "Gem i dagbogen".
 */
@Component({
  selector: 'app-log',
  imports: [FormsModule, RouterLink, Review, VoiceLog, PhotoLog, BackButton, Icon],
  template: `
    <main class="page pb-10">
      <header class="flex items-center gap-3">
        <app-back-button link="/" [queryParams]="backParams()" [label]="t.log.back" />
        <h1 #heading class="title outline-none" tabindex="-1">
          {{ result()?.items.length ? t.review.title : t.log.title }}
        </h1>
      </header>

      @if (result(); as r) {
        <app-review
          [result]="r"
          [date]="date()"
          [initialMeal]="meal()"
          [logSource]="source()"
          [placeId]="placeId()"
          (retry)="tryAgain()"
        />
      } @else {
        <div role="tablist" [attr.aria-label]="t.log.modes" class="segmented">
          @for (m of modes; track m.id) {
            <button
              type="button"
              role="tab"
              [id]="'tab-' + m.id"
              [attr.tabindex]="mode() === m.id ? 0 : -1"
              class="segment min-h-16 text-[13px] leading-4"
              [attr.aria-selected]="mode() === m.id"
              [attr.aria-disabled]="!m.enabled"
              [attr.aria-controls]="m.id === mode() ? 'panel-' + m.id : null"
              (click)="m.enabled && selectMode(m.id)"
              (keydown)="onTabKey($event)"
            >
              <span class="flex items-center gap-0.5" aria-hidden="true">
                @for (icon of tabIcons[m.id]; track icon) {
                  <app-icon [name]="icon" [size]="20" />
                }
              </span>
              <span>{{ t.log.tabs[m.id] }}</span>
              @if (!m.enabled) {
                <span class="muted text-xs font-normal">{{ t.log.comingSoon }}</span>
              }
            </button>
          }
        </div>

        @if (mode() === 'voice') {
          <app-voice-log
            [meal]="chosenMeal()"
            [date]="date()"
            [searchMeal]="meal()"
            (parsed)="showResult($event, 'voice')"
            (writeInstead)="writeInstead($event)"
            (photoInstead)="selectMode('photo')"
          />
        } @else if (mode() === 'photo') {
          <app-photo-log
            [withVoice]="false"
            [meal]="chosenMeal()"
            [date]="date()"
            [searchMeal]="meal()"
            (parsed)="showResult($event.result, $event.source, $event.placeId)"
          />
        } @else if (mode() === 'photoVoice') {
          <app-photo-log
            [withVoice]="true"
            [meal]="chosenMeal()"
            [date]="date()"
            [searchMeal]="meal()"
            (parsed)="showResult($event.result, $event.source, $event.placeId)"
          />
        } @else {
          <form
            id="panel-text"
            role="tabpanel"
            aria-labelledby="tab-text"
            class="flex flex-col gap-3"
            (ngSubmit)="submit()"
            novalidate
          >
            @if (offline()) {
              <p class="notice flex items-start gap-2" data-testid="offline-hint">
                <app-icon name="wifiOff" [size]="18" />{{ t.offline.offlineHint }}
              </p>
            }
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
              [attr.aria-describedby]="
                inputError() ? 'log-text-hint log-text-error' : 'log-text-hint'
              "
            ></textarea>
            <p id="log-text-hint" class="muted text-sm">{{ t.log.textHint }}</p>
            @if (inputError()) {
              <p id="log-text-error" class="field-error">{{ inputError() }}</p>
            }
            <button type="submit" class="btn-primary" [disabled]="busy()">
              <app-icon name="search" />{{ busy() ? t.common.loading : t.log.submit }}
            </button>
          </form>

          <p class="text-center font-semibold" role="status" aria-live="polite" data-testid="step">
            {{ step() || queued() }}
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
                @if (errorCode() !== 'RATE_LIMITED') {
                  <button type="button" class="link min-h-11" (click)="submit()">
                    {{ t.review.tryAgain }}
                  </button>
                }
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
      }
    </main>
  `,
})
export class Log implements OnInit, OnDestroy {
  private readonly log = inject(LogService);
  private readonly drafts = inject(ReviewDraftService);
  private readonly profiles = inject(ProfileService);
  private readonly network = inject(NetworkService);
  private readonly queue = inject(OfflineQueueService);
  protected readonly tabIcons = {
    voice: ['mic'],
    photo: ['camera'],
    photoVoice: ['camera', 'mic'],
    text: ['keyboard'],
  } as const;

  /** Query params ?dato=YYYY-MM-DD&maaltid=lunch (bound by the router). */
  readonly dato = input<string | undefined>();
  readonly maaltid = input<string | undefined>();
  /** Beta "offline": ?ko=<id> opens a queued log's review (from the diary's list). */
  readonly ko = input<string | undefined>();

  protected readonly t = da;
  protected readonly modes = MODES;
  protected readonly mode = signal<Mode>('text');
  protected readonly text = signal('');
  protected readonly busy = signal(false);
  protected readonly step = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly errorCode = signal<string | null>(null);
  protected readonly inputError = signal<string | null>(null);
  protected readonly result = signal<ParseResult | null>(null);
  /** Beta "offline": "Gemt – sendes, når du er online" after queueing. */
  protected readonly queued = signal('');
  protected readonly offlineOn = computed(() => hasBetaFeature(this.profiles.profile(), 'offline'));
  /** No net and the beta switch on: logs go into the queue. */
  protected readonly offline = computed(() => this.offlineOn() && !this.network.online());
  /** How the shown review was logged (saved as log_source). */
  protected readonly source = signal<AiLogSource>('text');
  /** Beta "canteen": the place the shown review is saved with. */
  protected readonly placeId = signal<string | null>(null);

  protected readonly date = computed(() => {
    const d = this.dato();
    return isValidDateString(d) ? d : localDateString();
  });
  protected readonly chosenMeal = computed<Meal | undefined>(() => {
    const m = MealSchema.safeParse(this.maaltid());
    return m.success ? m.data : undefined;
  });
  protected readonly meal = computed<Meal>(() => this.chosenMeal() ?? mealForTime(new Date()));
  protected readonly backParams = computed(() =>
    this.date() === localDateString() ? {} : { dato: this.date() },
  );

  private readonly textarea = viewChild<ElementRef<HTMLTextAreaElement>>('textarea');
  private readonly heading = viewChild<ElementRef<HTMLHeadingElement>>('heading');
  private readonly voice = viewChild(VoiceLog);
  private readonly photo = viewChild(PhotoLog);
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    // Back from /search in pick mode: show the kept review (it restores its own rows and focus).
    const draft = this.drafts.resume();
    if (draft) {
      this.result.set(draft.result);
      this.source.set(draft.logSource ?? 'text');
      this.placeId.set(draft.placeId ?? null);
      this.mode.set(MODE_FOR_SOURCE[draft.logSource ?? 'text']);
    } else afterNextRender(() => this.textarea()?.nativeElement.focus());
  }

  ngOnInit(): void {
    const id = this.ko();
    if (id && !this.result()) void this.openQueued(id);
  }

  /** Beta "offline": the review of a log that was sent from the queue. */
  private async openQueued(id: string): Promise<void> {
    const item = await this.queue.get(id).catch(() => undefined);
    if (item?.status === 'ready' && item.result) {
      const source: AiLogSource = item.kind === 'photo' ? 'photo' : 'text';
      this.mode.set(MODE_FOR_SOURCE[source]);
      this.showResult(item.result, source);
    } else {
      this.error.set(da.offline.notFound);
    }
  }

  protected selectMode(mode: Mode): void {
    this.mode.set(mode);
    this.error.set(null);
    this.errorCode.set(null);
  }

  /** "Skriv i stedet" on the voice tab: switch to text, keeping the transcript if there is one. */
  protected writeInstead(text: string | undefined): void {
    if (text) this.text.set(text);
    this.selectMode('text');
    focusWhenReady(() => this.textarea()?.nativeElement);
  }

  protected showResult(result: ParseResult, source: AiLogSource, placeId?: string): void {
    this.drafts.clear();
    this.source.set(source);
    this.placeId.set(placeId ?? null);
    this.result.set(result);
    // Screen readers and keyboard users start at the review heading.
    focusWhenReady(() => this.heading()?.nativeElement);
  }

  /** Roving tabindex: arrow keys, Home and End move focus between the tabs. */
  protected onTabKey(event: KeyboardEvent): void {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const tabs = [
      ...((event.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLElement>(
        '[role=tab]',
      ) ?? []),
    ];
    const current = tabs.indexOf(document.activeElement as HTMLElement);
    const last = tabs.length - 1;
    let next = current <= 0 ? last : current - 1; // ArrowLeft, wrapping
    if (event.key === 'ArrowRight') next = current >= last ? 0 : current + 1;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = last;
    event.preventDefault();
    tabs[next]?.focus();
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
    this.errorCode.set(null);
    if (!text) return this.inputError.set(da.log.empty);
    if (text.length > PARSE_TEXT_MAX) return this.inputError.set(da.log.tooLong);
    this.inputError.set(null);
    this.queued.set('');
    if (this.offline()) return this.enqueue(text);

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
      this.showResult(result, 'text');
    } catch (err) {
      if (this.offlineOn() && isNetworkError(err)) {
        // "Online" but no answer (dead Wi-Fi): queue it instead of showing an error.
        this.clearTimers();
        this.step.set('');
        this.busy.set(false);
        return await this.enqueue(text);
      }
      this.error.set(apiErrorMessage(err));
      this.errorCode.set(apiErrorCode(err));
    } finally {
      this.clearTimers();
      this.step.set('');
      this.busy.set(false);
    }
  }

  /** Beta "offline": the text waits on the device until the browser is online. */
  private async enqueue(text: string): Promise<void> {
    this.busy.set(true);
    try {
      const meal = this.chosenMeal();
      await this.queue.enqueue({
        kind: 'text',
        text,
        date: this.date(),
        localTime: localTimeString(),
        ...(meal ? { meal } : {}),
      });
      this.text.set('');
      this.queued.set(da.offline.queued);
    } catch {
      this.error.set(da.common.genericError);
    } finally {
      this.busy.set(false);
    }
  }

  protected tryAgain(): void {
    this.drafts.clear();
    this.result.set(null);
    if (this.mode() === 'voice') {
      // The voice panel is created by the next render.
      setTimeout(() => this.voice()?.focus());
    } else if (this.mode() === 'photo' || this.mode() === 'photoVoice') {
      setTimeout(() => this.photo()?.focus());
    } else focusWhenReady(() => this.textarea()?.nativeElement);
  }
}
