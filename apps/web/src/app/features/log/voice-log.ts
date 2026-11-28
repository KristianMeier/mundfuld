import {
  Component,
  type ElementRef,
  type OnDestroy,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { type Meal, PARSE_TEXT_MAX, type ParseResult, hasBetaFeature } from '@mundfuld/shared';
import { apiErrorCode, apiErrorMessage } from '../../core/api/diary.service';
import { LogService, localTimeString } from '../../core/api/log.service';
import { ProfileService } from '../../core/api/profile.service';
import { NetworkService } from '../../core/offline/network.service';
import { da } from '../../shared/i18n/da';
import { STEP_DELAYS_MS } from './log-steps';
import { Recorder, type RecorderProblem, type Recording, type RecordingOutcome } from './recorder';

/** What the user can do about an error. */
type VoiceError = {
  message: string;
  code: string | null;
  action: 'retryTranscribe' | 'retryParse' | 'recordAgain' | null;
};

/** Transcription errors where sending the same audio again won't help. */
const RECORD_AGAIN_CODES = new Set([
  'UNSUPPORTED_AUDIO',
  'AUDIO_TOO_LONG',
  'EMPTY_TRANSCRIPT',
  'PAYLOAD_TOO_LARGE',
  'VALIDATION_FAILED',
]);
/** Parse errors where the recording's ai_requests row can't be used any more (the text can). */
const RECORDING_GONE_CODES = new Set(['ALREADY_PARSED', 'TRANSCRIPT_EXPIRED', 'NOT_FOUND']);

const PROBLEM_TEXT: Record<Exclude<RecorderProblem, 'denied'>, string> = {
  unsupported: da.log.voice.unsupported,
  noMic: da.log.voice.noMic,
  busy: da.log.voice.micBusy,
  failed: da.log.voice.micFailed,
};

/** "Tal" (SPEC.md F4): record → transcribe (Scribe) → edit the transcript → parse → review. */
import { Icon } from '../../shared/ui/icon';
@Component({
  selector: 'app-voice-log',
  imports: [FormsModule, RouterLink, Icon],
  providers: [Recorder],
  template: `
    <section
      id="panel-voice"
      role="tabpanel"
      aria-labelledby="tab-voice"
      class="flex flex-col gap-4"
    >
      @if (offline() && transcript() === null && !recording()) {
        <div class="notice flex flex-col gap-3" role="alert" data-testid="voice-offline">
          <p class="flex items-start gap-2">
            <app-icon name="wifiOff" [size]="18" />{{ t.offline.voiceNeedsNet }}
          </p>
          <div class="flex flex-wrap gap-4">
            <button type="button" class="link min-h-11" (click)="writeInstead.emit(undefined)">
              {{ t.offline.writeInstead }}
            </button>
            <button type="button" class="link min-h-11" (click)="photoInstead.emit()">
              {{ t.log.photo.takePhoto }}
            </button>
          </div>
        </div>
      }
      @if (transcript() === null) {
        @if (recorder.state() === 'idle' && busy() === null) {
          <p>{{ t.log.voice.intro }}</p>
          <p class="muted text-sm" id="voice-explain">{{ t.log.voice.micExplain }}</p>
        }
        <button
          #recordButton
          type="button"
          class="btn-primary flex min-h-16 items-center justify-center gap-3 text-lg aria-disabled:opacity-60"
          data-testid="record"
          [attr.aria-describedby]="recorder.state() === 'idle' ? 'voice-explain' : null"
          [attr.aria-disabled]="
            busy() !== null ||
            recorder.state() === 'requesting' ||
            recorder.state() === 'stopping' ||
            (offline() && !recording())
          "
          (click)="toggle()"
        >
          <span
            aria-hidden="true"
            class="inline-block size-4 bg-current"
            [class.rounded-full]="!recording()"
            [class.rounded-sm]="recording()"
          ></span>
          {{ recording() ? t.log.voice.stop : t.log.voice.start }}
        </button>

        @if (recording()) {
          <div class="flex flex-col items-center gap-2">
            <p role="timer" class="text-3xl font-bold tabular-nums" data-testid="timer">
              <span class="sr-only">{{ t.log.voice.timerLabel }}: </span
              >{{ clock(recorder.elapsed()) }}
              <span class="muted text-base font-normal">/ {{ clock(recorder.maxSeconds) }}</span>
            </p>
            <div
              class="h-3 w-full overflow-hidden rounded-full bg-[var(--color-line)]"
              aria-hidden="true"
              data-testid="meter"
            >
              <div
                class="h-full rounded-full bg-[var(--color-accent)] motion-safe:transition-[width] motion-safe:duration-100"
                [style.width.%]="levelPercent()"
              ></div>
            </div>
            <p class="muted text-sm">{{ t.log.voice.maxHint(recorder.maxSeconds) }}</p>
          </div>
        }
      } @else {
        <form class="flex flex-col gap-3" (ngSubmit)="submitTranscript()" novalidate>
          <label class="label" for="voice-transcript">{{ t.log.voice.transcriptLabel }}</label>
          <textarea
            #transcriptArea
            id="voice-transcript"
            name="transcript"
            class="input min-h-32 py-2"
            rows="4"
            [ngModel]="transcript()"
            (ngModelChange)="transcript.set($event)"
            [disabled]="busy() !== null"
            [attr.aria-invalid]="!!inputError()"
            [attr.aria-describedby]="
              inputError()
                ? 'voice-transcript-hint voice-transcript-error'
                : 'voice-transcript-hint'
            "
          ></textarea>
          <p id="voice-transcript-hint" class="muted text-sm">{{ t.log.voice.transcriptHint }}</p>
          @if (inputError()) {
            <p id="voice-transcript-error" class="field-error">{{ inputError() }}</p>
          }
          <button type="submit" class="btn-primary" [disabled]="busy() !== null">
            <app-icon name="search" />{{
              busy() === 'parsing' ? t.common.loading : t.log.voice.find
            }}
          </button>
          <button
            type="button"
            class="btn-secondary"
            [disabled]="busy() !== null"
            (click)="recordAgain()"
          >
            <app-icon name="refresh" />{{ t.log.voice.recordAgain }}
          </button>
        </form>
      }

      <p class="text-center font-semibold" role="status" aria-live="polite" data-testid="step">
        {{ step() }}
      </p>
      @if (busy() !== null) {
        <div class="flex flex-col gap-2" aria-hidden="true">
          <div class="card h-16 animate-pulse"></div>
          <div class="card h-16 animate-pulse"></div>
        </div>
      }

      @if (problem(); as p) {
        <div class="alert flex flex-col gap-3" role="alert" data-testid="problem">
          @if (p === 'denied') {
            <p class="font-semibold">{{ t.log.voice.deniedTitle }}</p>
            <p>{{ t.log.voice.denied }}</p>
            <ul class="flex list-disc flex-col gap-2 pl-5">
              <li>{{ t.log.voice.deniedChrome }}</li>
              <li>{{ t.log.voice.deniedSafari }}</li>
            </ul>
          } @else {
            <p>{{ problemText(p) }}</p>
          }
          <div class="flex flex-wrap gap-4">
            @if (p === 'denied' || p === 'busy' || p === 'failed') {
              <button type="button" class="link min-h-11" (click)="toggle()">
                {{ t.review.tryAgain }}
              </button>
            }
            <button type="button" class="link min-h-11" (click)="writeInstead.emit(undefined)">
              {{ t.log.voice.writeInstead }}
            </button>
          </div>
        </div>
      }

      @if (error(); as e) {
        <div class="alert flex flex-col gap-3" role="alert" data-testid="error">
          <p>{{ e.message }}</p>
          <div class="flex flex-wrap gap-4">
            @if (e.action === 'retryTranscribe') {
              <button type="button" class="link min-h-11" (click)="transcribe()">
                {{ t.review.tryAgain }}
              </button>
            } @else if (e.action === 'retryParse') {
              <button type="button" class="link min-h-11" (click)="submitTranscript()">
                {{ t.review.tryAgain }}
              </button>
            } @else if (e.action === 'recordAgain') {
              <button type="button" class="link min-h-11" (click)="recordAgain()">
                {{ t.log.voice.recordAgain }}
              </button>
            }
            @if (e.code !== 'RATE_LIMITED') {
              <button
                type="button"
                class="link min-h-11"
                (click)="writeInstead.emit(transcript() ?? undefined)"
              >
                {{ t.log.voice.writeInstead }}
              </button>
            }
            <a
              class="link inline-flex min-h-11 items-center"
              routerLink="/search"
              [queryParams]="searchParams()"
              >{{ t.review.searchManually }}</a
            >
          </div>
        </div>
      }
    </section>
  `,
})
export class VoiceLog implements OnDestroy {
  private readonly log = inject(LogService);
  private readonly profiles = inject(ProfileService);
  private readonly network = inject(NetworkService);
  protected readonly recorder = inject(Recorder);

  /** The meal chosen by the link (?maaltid=), if any; otherwise the server picks by the time. */
  readonly meal = input<Meal | undefined>();
  /** For "Søg manuelt". */
  readonly date = input.required<string>();
  readonly searchMeal = input.required<Meal>();

  readonly parsed = output<ParseResult>();
  /** "Skriv i stedet": switch to the text tab, optionally with the transcript. */
  readonly writeInstead = output<string | undefined>();
  /** Beta "offline": "Tag et billede" when there is no net (photos can wait in the queue). */
  readonly photoInstead = output<void>();

  protected readonly t = da;
  protected readonly busy = signal<'transcribing' | 'parsing' | null>(null);
  /** null until a transcript is shown for editing. */
  protected readonly transcript = signal<string | null>(null);
  protected readonly problem = signal<RecorderProblem | null>(null);
  protected readonly error = signal<VoiceError | null>(null);
  protected readonly inputError = signal<string | null>(null);
  private readonly parseStep = signal('');

  protected readonly recording = computed(() => this.recorder.state() === 'recording');
  /** Beta "offline": voice needs the net (Scribe), so it is never queued – say so. */
  protected readonly offline = computed(
    () => hasBetaFeature(this.profiles.profile(), 'offline') && !this.network.online(),
  );
  protected readonly levelPercent = computed(() => Math.round(this.recorder.level() * 100));
  protected readonly searchParams = computed(() => ({
    dato: this.date(),
    maaltid: this.searchMeal(),
  }));
  protected readonly step = computed(() => {
    const state = this.recorder.state();
    if (state === 'requesting') return da.log.steps.askingMic;
    if (state === 'recording') return da.log.steps.listening;
    if (state === 'stopping' || this.busy() === 'transcribing') return da.log.steps.transcribing;
    if (this.busy() === 'parsing') return this.parseStep();
    return '';
  });

  private readonly recordButton = viewChild<ElementRef<HTMLButtonElement>>('recordButton');
  private readonly transcriptArea = viewChild<ElementRef<HTMLTextAreaElement>>('transcriptArea');
  /** Kept only until the transcription succeeds, so "Prøv igen" can resend it. */
  private pending: Recording | null = null;
  /** The /transcribe row; used for one parse only (the server marks it as used). */
  private aiRequestId: string | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private destroyed = false;

  ngOnDestroy(): void {
    this.destroyed = true;
    this.clearTimers();
    this.pending = null;
  }

  /** Focus the record button (after "Prøv igen" on the review screen). */
  focus(): void {
    focusWhenReady(
      () => this.recordButton()?.nativeElement ?? this.transcriptArea()?.nativeElement,
    );
  }

  protected clock(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  protected problemText(p: Exclude<RecorderProblem, 'denied'>): string {
    return PROBLEM_TEXT[p];
  }

  protected async toggle(): Promise<void> {
    if (this.recording()) {
      this.recorder.stop();
      return;
    }
    if (this.recorder.state() !== 'idle' || this.busy() !== null || this.offline()) return;
    this.problem.set(null);
    this.error.set(null);
    this.inputError.set(null);
    this.pending = null;
    this.aiRequestId = null;
    const problem = await this.recorder.start((outcome) => void this.onRecorded(outcome));
    if (problem && !this.destroyed) this.problem.set(problem);
  }

  private async onRecorded(outcome: RecordingOutcome): Promise<void> {
    if (this.destroyed) return;
    if (!outcome.ok) {
      const message = {
        tooBig: da.log.voice.tooBig,
        empty: da.log.voice.emptyRecording,
        failed: da.log.voice.micFailed,
      }[outcome.reason];
      this.error.set({ message, code: null, action: 'recordAgain' });
      return;
    }
    this.pending = outcome.recording;
    await this.transcribe();
  }

  protected async transcribe(): Promise<void> {
    const recording = this.pending;
    if (!recording || this.busy() !== null) return;
    this.error.set(null);
    this.busy.set('transcribing');
    let text: string;
    try {
      const res = await this.log.transcribe(recording.blob, recording.filename);
      if (this.destroyed) return;
      this.pending = null;
      this.aiRequestId = res.aiRequestId;
      text = res.transcript.trim();
    } catch (err) {
      if (this.destroyed) return;
      const code = apiErrorCode(err);
      const action =
        code === 'RATE_LIMITED'
          ? null
          : code && RECORD_AGAIN_CODES.has(code)
            ? 'recordAgain'
            : 'retryTranscribe';
      if (action !== 'retryTranscribe') this.pending = null;
      this.error.set({ message: apiErrorMessage(err), code, action });
      this.busy.set(null);
      return;
    }
    this.busy.set(null);

    const autoSend = this.profiles.profile()?.autoSendTranscript ?? false;
    if (autoSend && text && text.length <= PARSE_TEXT_MAX) {
      await this.parse(text);
      return;
    }
    this.showTranscript(text);
    if (!text) this.inputError.set(da.log.voice.emptyTranscript);
    else if (text.length > PARSE_TEXT_MAX) this.inputError.set(da.log.tooLong);
  }

  protected async submitTranscript(): Promise<void> {
    if (this.busy() !== null) return;
    const text = (this.transcript() ?? '').trim();
    this.error.set(null);
    if (!text) return this.inputError.set(da.log.voice.emptyTranscript);
    if (text.length > PARSE_TEXT_MAX) return this.inputError.set(da.log.tooLong);
    this.inputError.set(null);
    await this.parse(text);
  }

  private async parse(text: string): Promise<void> {
    this.busy.set('parsing');
    this.error.set(null);
    this.parseStep.set(da.log.steps.matching);
    this.timers.push(
      setTimeout(() => this.parseStep.set(da.log.steps.almost), STEP_DELAYS_MS.almost),
    );
    const aiRequestId = this.aiRequestId;
    // The server marks the row as used on the first parse, even if it fails; a retry is a
    // plain text parse.
    this.aiRequestId = null;
    try {
      const meal = this.meal();
      const result = await this.log.parseText({
        text,
        localTime: localTimeString(),
        ...(meal ? { meal } : {}),
        ...(aiRequestId ? { aiRequestId } : {}),
      });
      if (this.destroyed) return;
      this.parsed.emit(result);
    } catch (err) {
      if (this.destroyed) return;
      const code = apiErrorCode(err);
      const action =
        code === 'RATE_LIMITED'
          ? null
          : code && RECORDING_GONE_CODES.has(code)
            ? null
            : 'retryParse';
      this.error.set({ message: apiErrorMessage(err), code, action });
      // Auto-send failed: show the transcript so the user can fix it or try again.
      if (this.transcript() === null) this.showTranscript(text, false);
    } finally {
      this.clearTimers();
      this.parseStep.set('');
      this.busy.set(null);
    }
  }

  protected recordAgain(): void {
    this.transcript.set(null);
    this.error.set(null);
    this.inputError.set(null);
    this.pending = null;
    this.aiRequestId = null;
    focusWhenReady(() => this.recordButton()?.nativeElement);
  }

  private showTranscript(text: string, focus = true): void {
    this.transcript.set(text);
    if (focus) focusWhenReady(() => this.transcriptArea()?.nativeElement);
  }

  private clearTimers(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }
}

/** Focuses the element once the next render has created it. */
export function focusWhenReady(el: () => HTMLElement | undefined, attempts = 5): void {
  setTimeout(() => {
    const target = el();
    if (target) target.focus();
    else if (attempts > 0) focusWhenReady(el, attempts - 1);
  });
}
