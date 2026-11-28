import { Component, type OnDestroy, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { REFINE_TEXT_MAX } from '@mundfuld/shared';
import { apiErrorMessage } from '../../core/api/diary.service';
import { LogService } from '../../core/api/log.service';
import { da } from '../../shared/i18n/da';
import { Icon } from '../../shared/ui/icon';
import { Recorder, type RecorderProblem, type RecordingOutcome } from './recorder';

/** What the user wants corrected; `aiRequestId` is the /transcribe row of a spoken correction. */
export type RefineSubmit = { text: string; aiRequestId?: string };

const PROBLEM_TEXT: Record<RecorderProblem, string> = {
  unsupported: da.log.voice.unsupported,
  denied: da.log.voice.denied,
  noMic: da.log.voice.noMic,
  busy: da.log.voice.micBusy,
  failed: da.log.voice.micFailed,
};

/**
 * Beta "refine" (TODO 8.2): a text field and "Ret med stemme" under the review list. Voice is
 * transcribed first (/api/log/transcribe), so the spoken correction reuses that row and counts
 * as one AI request. The review screen sends the correction and applies the edit list.
 */
@Component({
  selector: 'app-refine-panel',
  imports: [FormsModule, Icon],
  providers: [Recorder],
  template: `
    <section
      class="card flex flex-col gap-3"
      aria-labelledby="refine-title"
      data-testid="refine-panel"
    >
      <h2 id="refine-title" class="heading">{{ t.title }}</h2>
      <div>
        <label class="label" for="refine-text">{{ t.label }}</label>
        <textarea
          id="refine-text"
          class="input min-h-20"
          rows="2"
          [maxlength]="max"
          [placeholder]="t.placeholder"
          [disabled]="working()"
          [attr.aria-describedby]="error() ? 'refine-error' : null"
          [(ngModel)]="text"
        ></textarea>
      </div>
      @if (error()) {
        <p id="refine-error" class="alert" role="alert">{{ error() }}</p>
      }
      <div class="flex flex-wrap gap-3">
        <button
          type="button"
          class="btn-primary w-auto flex-1"
          data-role="refine-submit"
          [disabled]="working()"
          (click)="submitText()"
        >
          <app-icon name="pencil" [size]="18" />{{ busy() ? t.working : t.submit }}
        </button>
        <button
          type="button"
          class="btn-secondary w-auto flex-1"
          data-role="refine-voice"
          [attr.aria-pressed]="recording()"
          [disabled]="busy() || transcribing() || recorder.state() === 'stopping'"
          (click)="toggleVoice()"
        >
          <app-icon [name]="recording() ? 'stop' : 'mic'" [size]="18" />{{
            recording() ? t.stopVoice : t.voice
          }}
        </button>
      </div>
    </section>
  `,
})
export class RefinePanel implements OnDestroy {
  private readonly log = inject(LogService);
  protected readonly recorder = inject(Recorder);

  /** True while the review screen waits for the edit list. */
  readonly busy = input(false);
  readonly refine = output<RefineSubmit>();

  protected readonly t = da.refine;
  protected readonly max = REFINE_TEXT_MAX;
  protected text = '';
  protected readonly error = signal<string | null>(null);
  protected readonly transcribing = signal(false);
  protected readonly recording = computed(() => this.recorder.state() === 'recording');
  protected readonly working = computed(
    () => this.busy() || this.transcribing() || this.recording(),
  );
  private destroyed = false;

  ngOnDestroy(): void {
    this.destroyed = true;
    this.recorder.stop();
  }

  /** Clears the field after the review screen applied the correction. */
  clear(): void {
    this.text = '';
    this.error.set(null);
  }

  protected submitText(): void {
    const text = this.text.trim();
    if (!text) {
      this.error.set(this.t.empty);
      return;
    }
    if (text.length > REFINE_TEXT_MAX) {
      this.error.set(this.t.tooLong);
      return;
    }
    this.error.set(null);
    this.refine.emit({ text });
  }

  protected async toggleVoice(): Promise<void> {
    if (this.recording()) {
      this.recorder.stop();
      return;
    }
    if (this.recorder.state() !== 'idle') return;
    this.error.set(null);
    const problem = await this.recorder.start((outcome) => void this.onRecorded(outcome));
    if (problem && !this.destroyed) this.error.set(PROBLEM_TEXT[problem]);
  }

  private async onRecorded(outcome: RecordingOutcome): Promise<void> {
    if (this.destroyed) return;
    if (!outcome.ok) {
      this.error.set(
        {
          tooBig: da.log.voice.tooBig,
          empty: da.log.voice.emptyRecording,
          failed: da.log.voice.micFailed,
        }[outcome.reason],
      );
      return;
    }
    this.transcribing.set(true);
    try {
      const res = await this.log.transcribe(outcome.recording.blob, outcome.recording.filename);
      if (this.destroyed) return;
      const text = res.transcript.trim().slice(0, REFINE_TEXT_MAX);
      this.text = text;
      if (!text) {
        this.error.set(da.log.voice.emptyTranscript);
        return;
      }
      this.refine.emit({ text, aiRequestId: res.aiRequestId });
    } catch (err) {
      if (!this.destroyed) this.error.set(apiErrorMessage(err));
    } finally {
      this.transcribing.set(false);
    }
  }
}
