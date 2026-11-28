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
import { RouterLink } from '@angular/router';
import {
  LOG_UPLOAD_MAX_BYTES,
  type Meal,
  PLACE_NAME_MAX,
  type ParseResult,
  hasBetaFeature,
} from '@mundfuld/shared';
import { apiErrorCode, apiErrorMessage } from '../../core/api/diary.service';
import { LogService, localTimeString } from '../../core/api/log.service';
import { ProfileService } from '../../core/api/profile.service';
import { NetworkService } from '../../core/offline/network.service';
import { OfflineQueueService, isNetworkError } from '../../core/offline/offline-queue.service';
import { PlaceService } from '../../core/api/places.service';
import { da } from '../../shared/i18n/da';
import {
  type CompressProblem,
  type CompressedImage,
  CompressError,
  compressImage,
} from './image-compress';
import { PHOTO_STEP_DELAYS_MS } from './log-steps';
import { Recorder, type RecorderProblem, type Recording, type RecordingOutcome } from './recorder';
import { focusWhenReady } from './voice-log';

export type PhotoSource = 'photo' | 'photo_voice';
/** placeId: beta "canteen" – the saved place the review's entries are saved with. */
export type PhotoParsed = { result: ParseResult; source: PhotoSource; placeId?: string };

/** What the user can do about an error. */
type PhotoError = {
  message: string;
  code: string | null;
  action: 'retry' | 'recordAgain' | 'newPhoto' | null;
};

/** Errors where the photo itself has to change. */
const NEW_PHOTO_CODES = new Set(['UNSUPPORTED_IMAGE', 'PAYLOAD_TOO_LARGE', 'VALIDATION_FAILED']);
/** Errors where the comment has to be recorded again. */
const RECORD_AGAIN_CODES = new Set(['UNSUPPORTED_AUDIO', 'AUDIO_TOO_LONG', 'EMPTY_TRANSCRIPT']);

const COMPRESS_TEXT: Record<CompressProblem, string> = {
  unreadable: da.log.photo.unreadable,
  tooBig: da.log.photo.tooBig,
  failed: da.log.photo.failed,
};

const MIC_TEXT: Record<Exclude<RecorderProblem, 'denied'>, string> = {
  unsupported: da.log.voice.unsupported,
  noMic: da.log.voice.noMic,
  busy: da.log.voice.micBusy,
  failed: da.log.voice.micFailed,
};

/**
 * "Billede" and "Billede + tale" (SPEC.md F4, 6.1): take or pick a photo → compress it in the
 * browser → [record a short comment] → ONE multipart POST /api/log/parse → review. The photo
 * and recording live only in memory (an object URL for the preview) and are dropped on destroy.
 */
import { Icon } from '../../shared/ui/icon';
@Component({
  selector: 'app-photo-log',
  imports: [RouterLink, Icon],
  providers: [Recorder],
  template: `
    <section
      [id]="'panel-' + tabId()"
      role="tabpanel"
      [attr.aria-labelledby]="'tab-' + tabId()"
      class="flex flex-col gap-4"
    >
      <input
        #cameraInput
        type="file"
        accept="image/*"
        capture="environment"
        class="sr-only"
        tabindex="-1"
        aria-hidden="true"
        data-testid="camera-input"
        (change)="onFile($event)"
      />
      <input
        #galleryInput
        type="file"
        accept="image/*"
        class="sr-only"
        tabindex="-1"
        aria-hidden="true"
        data-testid="gallery-input"
        (change)="onFile($event)"
      />

      @if (offline()) {
        <p class="notice flex items-start gap-2" data-testid="offline-hint">
          <app-icon name="wifiOff" [size]="18" />{{
            withVoice() && photo() ? t.offline.commentNeedsNet : t.offline.offlineHint
          }}
        </p>
      }
      @if (canteenOn()) {
        <div class="card flex flex-col gap-3" data-testid="canteen">
          <label class="flex min-h-11 cursor-pointer items-center gap-3">
            <app-icon name="utensils" [size]="18" />
            <span class="flex-1 font-semibold">{{ t.canteen.toggle }}</span>
            <input
              type="checkbox"
              role="switch"
              class="switch"
              data-testid="canteen-toggle"
              aria-describedby="canteen-hint"
              [checked]="places.canteenMode()"
              [disabled]="locked()"
              (change)="setCanteen($event)"
            />
          </label>
          <p id="canteen-hint" class="muted text-sm">{{ t.canteen.toggleHint }}</p>
          @if (places.canteenMode()) {
            @if (places.places().length) {
              <label class="label" for="canteen-place">{{ t.canteen.place }}</label>
              <select
                id="canteen-place"
                class="input"
                data-testid="canteen-place"
                aria-describedby="canteen-place-hint"
                [disabled]="locked()"
                (change)="choosePlace($event)"
              >
                <option value="" [selected]="!places.activeId()">{{ t.canteen.noPlace }}</option>
                @for (pl of places.places(); track pl.id) {
                  <option [value]="pl.id" [selected]="pl.id === places.activeId()">
                    {{ pl.name }}
                  </option>
                }
              </select>
              <p id="canteen-place-hint" class="muted text-sm">{{ t.canteen.placeHint }}</p>
            }
            @if (addingPlace()) {
              <form class="flex flex-col gap-2" (submit)="savePlace($event)" novalidate>
                <label class="label" for="canteen-new-place">{{ t.canteen.newPlaceLabel }}</label>
                <input
                  #placeName
                  id="canteen-new-place"
                  class="input"
                  data-testid="canteen-new-place"
                  [attr.maxlength]="placeNameMax"
                  [placeholder]="t.canteen.newPlacePlaceholder"
                  [attr.aria-invalid]="!!placeError()"
                  [attr.aria-describedby]="placeError() ? 'canteen-place-error' : null"
                />
                @if (placeError(); as e) {
                  <p id="canteen-place-error" class="field-error">{{ e }}</p>
                }
                <div class="flex flex-wrap gap-4">
                  <button
                    type="submit"
                    class="btn-secondary"
                    data-testid="canteen-save-place"
                    [disabled]="placeBusy()"
                  >
                    {{ t.canteen.savePlace }}
                  </button>
                  <button type="button" class="link min-h-11" (click)="addingPlace.set(false)">
                    {{ t.canteen.cancel }}
                  </button>
                </div>
              </form>
            } @else {
              <div class="flex flex-wrap gap-4">
                <button
                  type="button"
                  class="link min-h-11"
                  data-testid="canteen-add-place"
                  [disabled]="locked()"
                  (click)="startAddPlace()"
                >
                  {{ t.canteen.newPlace }}
                </button>
                @if (places.active(); as a) {
                  <button
                    type="button"
                    class="link min-h-11"
                    data-testid="canteen-delete-place"
                    [disabled]="locked() || placeBusy()"
                    (click)="deletePlace(a.id, a.name)"
                  >
                    {{ t.canteen.deletePlace(a.name) }}
                  </button>
                }
              </div>
            }
            <p class="muted text-sm" role="status" aria-live="polite">{{ placeStatus() }}</p>
          }
        </div>
      }

      @if (photo(); as p) {
        <figure class="flex flex-col gap-2">
          <img
            [src]="previewUrl()"
            [alt]="t.log.photo.preview"
            [width]="p.width"
            [height]="p.height"
            class="max-h-72 w-full rounded-xl border border-[var(--color-line)] object-contain"
            data-testid="preview"
          />
        </figure>
        <button
          type="button"
          class="link min-h-11 self-start"
          [disabled]="locked()"
          (click)="changePhoto()"
        >
          {{ t.log.photo.changePhoto }}
        </button>

        @if (withVoice()) {
          <p class="muted text-sm" id="comment-hint">{{ t.log.photo.recordHint }}</p>
          <button
            #mainButton
            type="button"
            class="btn-primary flex min-h-16 items-center justify-center gap-3 text-lg aria-disabled:opacity-60"
            data-testid="record"
            aria-describedby="comment-hint"
            [attr.aria-disabled]="
              busy() ||
              recorder.state() === 'requesting' ||
              recorder.state() === 'stopping' ||
              (offline() && !recording())
            "
            (click)="toggleRecording()"
          >
            <span
              aria-hidden="true"
              class="inline-block size-4 bg-current"
              [class.rounded-full]="!recording()"
              [class.rounded-sm]="recording()"
            ></span>
            {{ recording() ? t.log.photo.stopComment : t.log.photo.recordComment }}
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
              >
                <div
                  class="h-full rounded-full bg-[var(--color-accent)] motion-safe:transition-[width] motion-safe:duration-100"
                  [style.width.%]="levelPercent()"
                ></div>
              </div>
            </div>
          } @else {
            <button
              type="button"
              class="btn-secondary"
              data-testid="send-without-comment"
              [disabled]="locked()"
              (click)="send(false)"
            >
              {{ t.log.photo.sendWithoutComment }}
            </button>
          }
        } @else {
          <button
            #mainButton
            type="button"
            class="btn-primary"
            data-testid="find"
            [disabled]="busy()"
            (click)="send(false)"
          >
            <app-icon name="search" />{{ busy() ? t.common.loading : t.log.photo.find }}
          </button>
        }
      } @else {
        <p>{{ withVoice() ? t.log.photo.introVoice : t.log.photo.intro }}</p>
        <p class="muted text-sm" id="photo-privacy">{{ t.log.photo.privacy }}</p>
        <button
          #takeButton
          type="button"
          class="btn-primary min-h-14 text-lg"
          data-testid="take-photo"
          aria-describedby="photo-privacy"
          [disabled]="preparing()"
          (click)="cameraInput.click()"
        >
          <app-icon name="camera" />{{ t.log.photo.takePhoto }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          data-testid="choose-photo"
          [disabled]="preparing()"
          (click)="galleryInput.click()"
        >
          <app-icon name="image" />{{ t.log.photo.choosePhoto }}
        </button>
      }

      <p class="text-center font-semibold" role="status" aria-live="polite" data-testid="step">
        {{ step() }}
      </p>
      @if (busy() || preparing()) {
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
            <p>{{ micText(p) }}</p>
          }
          <div class="flex flex-wrap gap-4">
            <button type="button" class="link min-h-11" (click)="send(false)">
              {{ t.log.photo.sendWithoutComment }}
            </button>
          </div>
        </div>
      }

      @if (error(); as e) {
        <div class="alert flex flex-col gap-3" role="alert" data-testid="error">
          <p>{{ e.message }}</p>
          <div class="flex flex-wrap gap-4">
            @if (e.action === 'retry') {
              <button type="button" class="link min-h-11" (click)="retry()">
                {{ t.review.tryAgain }}
              </button>
            } @else if (e.action === 'recordAgain') {
              <button type="button" class="link min-h-11" (click)="toggleRecording()">
                {{ t.log.photo.recordAgain }}
              </button>
            } @else if (e.action === 'newPhoto') {
              <button type="button" class="link min-h-11" (click)="changePhoto()">
                {{ t.log.photo.changePhoto }}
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
export class PhotoLog implements OnDestroy {
  private readonly log = inject(LogService);
  private readonly profiles = inject(ProfileService);
  private readonly network = inject(NetworkService);
  private readonly queue = inject(OfflineQueueService);
  protected readonly recorder = inject(Recorder);
  protected readonly places = inject(PlaceService);

  /** false = "Billede", true = "Billede + tale". */
  readonly withVoice = input(false);
  /** The meal chosen by the link (?maaltid=), if any; otherwise the server picks by the time. */
  readonly meal = input<Meal | undefined>();
  /** For "Søg manuelt". */
  readonly date = input.required<string>();
  readonly searchMeal = input.required<Meal>();

  readonly parsed = output<PhotoParsed>();

  protected readonly t = da;
  protected readonly photo = signal<CompressedImage | null>(null);
  protected readonly previewUrl = signal<string | null>(null);
  protected readonly preparing = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<PhotoError | null>(null);
  protected readonly problem = signal<RecorderProblem | null>(null);
  private readonly sendStep = signal('');
  /** Beta "offline": "Gemt – sendes, når du er online" after queueing. */
  private readonly queued = signal('');

  private readonly offlineOn = computed(() => hasBetaFeature(this.profiles.profile(), 'offline'));
  /** No net and the beta switch on: the photo (never the comment) goes into the queue. */
  protected readonly offline = computed(() => this.offlineOn() && !this.network.online());

  protected readonly tabId = computed(() => (this.withVoice() ? 'photoVoice' : 'photo'));
  /** Beta "canteen": "Kantine/buffet" and saved places. */
  protected readonly canteenOn = computed(() => hasBetaFeature(this.profiles.profile(), 'canteen'));
  protected readonly addingPlace = signal(false);
  protected readonly placeBusy = signal(false);
  protected readonly placeError = signal<string | null>(null);
  protected readonly placeStatus = signal('');
  protected readonly placeNameMax = PLACE_NAME_MAX;
  private readonly placeName = viewChild<ElementRef<HTMLInputElement>>('placeName');
  protected readonly recording = computed(() => this.recorder.state() === 'recording');
  protected readonly locked = computed(
    () => this.busy() || this.preparing() || this.recorder.state() !== 'idle',
  );
  protected readonly levelPercent = computed(() => Math.round(this.recorder.level() * 100));
  protected readonly searchParams = computed(() => ({
    dato: this.date(),
    maaltid: this.searchMeal(),
  }));
  protected readonly step = computed(() => {
    if (this.preparing()) return da.log.photo.preparing;
    const state = this.recorder.state();
    if (state === 'requesting') return da.log.steps.askingMic;
    if (state === 'recording') return da.log.steps.listening;
    if (state === 'stopping') return da.log.steps.transcribing;
    return this.busy() ? this.sendStep() : this.queued();
  });

  private readonly takeButton = viewChild<ElementRef<HTMLButtonElement>>('takeButton');
  private readonly mainButton = viewChild<ElementRef<HTMLButtonElement>>('mainButton');
  /** The comment, kept until the parse succeeds so "Prøv igen" can resend it. */
  private comment: Recording | null = null;
  private lastWithComment = false;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private destroyed = false;

  ngOnDestroy(): void {
    this.destroyed = true;
    this.clearTimers();
    this.dropPhoto();
    this.comment = null;
  }

  /** Focus the first action (after switching tab or "Prøv igen" on the review screen). */
  focus(): void {
    focusWhenReady(() => this.mainButton()?.nativeElement ?? this.takeButton()?.nativeElement);
  }

  protected async setCanteen(event: Event): Promise<void> {
    const on = (event.target as HTMLInputElement).checked;
    this.places.canteenMode.set(on);
    this.placeStatus.set('');
    if (!on) {
      this.addingPlace.set(false);
      return;
    }
    try {
      // Picks the place used last time, so "Seneste" shows its foods first again.
      await this.places.activateRecent();
    } catch (err) {
      this.placeStatus.set(apiErrorMessage(err));
    }
  }

  protected choosePlace(event: Event): void {
    const id = (event.target as HTMLSelectElement).value;
    this.places.activeId.set(id || null);
    this.placeStatus.set('');
  }

  protected startAddPlace(): void {
    this.placeError.set(null);
    this.placeStatus.set('');
    this.addingPlace.set(true);
    focusWhenReady(() => this.placeName()?.nativeElement);
  }

  protected async savePlace(event: Event): Promise<void> {
    event.preventDefault();
    const name = this.placeName()?.nativeElement.value.trim() ?? '';
    if (!name) {
      this.placeError.set(da.canteen.emptyName);
      return;
    }
    this.placeBusy.set(true);
    this.placeError.set(null);
    try {
      const place = await this.places.create(name);
      this.addingPlace.set(false);
      this.placeStatus.set(da.canteen.saved(place.name));
    } catch (err) {
      this.placeError.set(apiErrorMessage(err));
    } finally {
      this.placeBusy.set(false);
    }
  }

  protected async deletePlace(id: string, name: string): Promise<void> {
    this.placeBusy.set(true);
    try {
      await this.places.remove(id);
      this.placeStatus.set(da.canteen.deleted(name));
    } catch (err) {
      this.placeStatus.set(apiErrorMessage(err));
    } finally {
      this.placeBusy.set(false);
    }
  }

  protected clock(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  protected micText(p: Exclude<RecorderProblem, 'denied'>): string {
    return MIC_TEXT[p];
  }

  protected async onFile(event: Event): Promise<void> {
    const el = event.target as HTMLInputElement;
    const file = el.files?.[0];
    // Reset so picking the same file again still fires `change`.
    el.value = '';
    if (file) await this.usePhoto(file);
  }

  /** Compresses the picked photo and shows the preview. */
  async usePhoto(file: Blob): Promise<void> {
    if (this.preparing() || this.busy()) return;
    this.error.set(null);
    this.problem.set(null);
    this.queued.set('');
    this.preparing.set(true);
    try {
      const image = await compressImage(file);
      if (this.destroyed) return;
      this.dropPhoto();
      this.photo.set(image);
      this.previewUrl.set(URL.createObjectURL(image.blob));
      this.focus();
    } catch (err) {
      if (this.destroyed) return;
      const problem = err instanceof CompressError ? err.problem : 'failed';
      this.error.set({ message: COMPRESS_TEXT[problem], code: null, action: null });
    } finally {
      this.preparing.set(false);
    }
  }

  protected changePhoto(): void {
    this.dropPhoto();
    this.comment = null;
    this.error.set(null);
    this.problem.set(null);
    focusWhenReady(() => this.takeButton()?.nativeElement);
  }

  protected async toggleRecording(): Promise<void> {
    if (this.recording()) {
      this.recorder.stop();
      return;
    }
    if (this.recorder.state() !== 'idle' || this.busy() || !this.photo() || this.offline()) return;
    this.problem.set(null);
    this.error.set(null);
    this.comment = null;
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
    this.comment = outcome.recording;
    await this.send(true);
  }

  protected retry(): Promise<void> {
    return this.send(this.lastWithComment);
  }

  /** ONE call with the photo (and the comment for "Billede + tale"). */
  async send(withComment: boolean): Promise<void> {
    const photo = this.photo();
    const comment = withComment ? this.comment : null;
    if (!photo || this.busy() || (withComment && !comment)) return;
    this.error.set(null);
    this.problem.set(null);
    if (comment && photo.blob.size + comment.blob.size > LOG_UPLOAD_MAX_BYTES) {
      this.comment = null;
      this.error.set({ message: da.log.photo.together, code: null, action: 'recordAgain' });
      return;
    }
    if (!comment && this.offline()) return this.enqueue(photo.blob);
    this.lastWithComment = !!comment;
    this.busy.set(true);
    this.stageSteps(!!comment);
    try {
      const meal = this.meal();
      const canteen = this.canteenOn() && this.places.canteenMode();
      const placeId = canteen ? this.places.activeId() : null;
      const result = await this.log.parseMedia({
        image: photo.blob,
        localTime: localTimeString(),
        ...(meal ? { meal } : {}),
        ...(canteen ? { canteen: true } : {}),
        ...(comment ? { audio: { blob: comment.blob, filename: comment.filename } } : {}),
      });
      if (this.destroyed) return;
      this.comment = null;
      this.parsed.emit({
        result,
        source: comment ? 'photo_voice' : 'photo',
        ...(placeId ? { placeId } : {}),
      });
    } catch (err) {
      if (this.destroyed) return;
      if (!comment && this.offlineOn() && isNetworkError(err)) {
        // "Online" but no answer (dead Wi-Fi): queue the photo instead of showing an error.
        this.clearTimers();
        this.busy.set(false);
        return await this.enqueue(photo.blob);
      }
      const code = apiErrorCode(err);
      let action: PhotoError['action'] = 'retry';
      if (code === 'RATE_LIMITED') action = null;
      else if (code && RECORD_AGAIN_CODES.has(code)) action = 'recordAgain';
      else if (code === 'PAYLOAD_TOO_LARGE' && comment) action = 'recordAgain';
      else if (code && NEW_PHOTO_CODES.has(code)) action = 'newPhoto';
      if (action === 'recordAgain') this.comment = null;
      this.error.set({ message: apiErrorMessage(err), code, action });
    } finally {
      this.clearTimers();
      this.sendStep.set('');
      this.busy.set(false);
    }
  }

  /** Beta "offline": the compressed photo waits on the device until the browser is online. */
  private async enqueue(image: Blob): Promise<void> {
    this.busy.set(true);
    try {
      const meal = this.meal();
      await this.queue.enqueue({
        kind: 'photo',
        image,
        date: this.date(),
        localTime: localTimeString(),
        ...(meal ? { meal } : {}),
      });
      if (this.destroyed) return;
      this.dropPhoto();
      this.comment = null;
      this.queued.set(da.offline.queued);
      focusWhenReady(() => this.takeButton()?.nativeElement);
    } catch {
      if (!this.destroyed) {
        this.error.set({ message: da.common.genericError, code: null, action: null });
      }
    } finally {
      this.busy.set(false);
    }
  }

  private stageSteps(withComment: boolean): void {
    const delays = withComment ? PHOTO_STEP_DELAYS_MS.withVoice : PHOTO_STEP_DELAYS_MS.photoOnly;
    this.sendStep.set(withComment ? da.log.steps.transcribing : da.log.steps.looking);
    this.timers.push(
      setTimeout(() => this.sendStep.set(da.log.steps.looking), delays.looking),
      setTimeout(() => this.sendStep.set(da.log.steps.matching), delays.matching),
      setTimeout(() => this.sendStep.set(da.log.steps.almost), delays.almost),
    );
  }

  private dropPhoto(): void {
    const url = this.previewUrl();
    if (url) URL.revokeObjectURL(url);
    this.previewUrl.set(null);
    this.photo.set(null);
  }

  private clearTimers(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }
}
