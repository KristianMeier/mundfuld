import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import {
  type DiaryDay,
  type ProteinSuggestion,
  type ProteinSuggestions,
  mealForTime,
} from '@mundfuld/shared';
import { DiaryService, apiErrorMessage } from '../../core/api/diary.service';
import { SuggestionsService } from '../../core/api/suggestions.service';
import { localDateString } from '../../shared/format/date';
import { formatDa } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';
import { Icon } from '../../shared/ui/icon';

/** The message for a status, from the template in da.whatsMissing (no AI wording). */
export function suggestionsText(s: ProteinSuggestions): string {
  const t = da.whatsMissing;
  switch (s.status) {
    case 'reached':
      return t.reached;
    case 'no_target':
      return t.noTarget;
    case 'no_room':
      return t.noRoom;
    case 'none':
      return t.none;
    case 'suggestions':
      return t.intro(
        formatDa(s.proteinLeft ?? 0, 0),
        s.kcalLeft === null ? null : formatDa(s.kcalLeft, 0),
      );
  }
}

/**
 * Beta "whatsMissing" (TODO 8.10) in the diary: "Hvad mangler jeg i dag?" – when the protein
 * target is not reached, FCDB foods (and favourites) with much protein per kcal that fit the
 * kcal left. Collapsed until asked; "Tilføj" logs the suggested amount.
 */
@Component({
  selector: 'app-whats-missing',
  imports: [Icon],
  template: `
    <section
      class="card flex flex-col gap-3"
      aria-labelledby="whats-missing-h"
      data-testid="whats-missing"
    >
      <div class="flex items-center justify-between gap-3">
        <h2 id="whats-missing-h" class="heading">{{ t.title }}</h2>
        <button
          type="button"
          class="btn-quiet text-[15px]"
          data-role="whats-missing-toggle"
          [attr.aria-expanded]="open()"
          aria-controls="whats-missing-body"
          (click)="toggle()"
        >
          <app-icon name="target" [size]="16" />{{ open() ? t.hide : t.show }}
        </button>
      </div>
      @if (open()) {
        <div id="whats-missing-body" class="flex flex-col gap-3" aria-live="polite">
          @if (data(); as s) {
            <p data-testid="whats-missing-text">{{ text(s) }}</p>
            @if (s.suggestions.length) {
              <ul class="divide-y divide-[var(--color-line)]">
                @for (item of s.suggestions; track item.food.id) {
                  <li class="flex items-center justify-between gap-3 py-2">
                    <span class="min-w-0">
                      <span class="block font-medium">{{ item.food.name }}</span>
                      <span class="muted num block text-sm">
                        {{ itemLine(item) }}
                      </span>
                    </span>
                    <button
                      type="button"
                      class="icon-btn shrink-0"
                      [attr.aria-label]="t.add(item.food.name)"
                      [disabled]="busy()"
                      (click)="add(item)"
                    >
                      <app-icon name="plus" [size]="18" />
                    </button>
                  </li>
                }
              </ul>
              <p class="muted text-sm">{{ t.source }}</p>
            }
          } @else if (error()) {
            <p class="alert" role="alert">{{ error() }}</p>
          } @else {
            <p class="muted">{{ t.loading }}</p>
          }
        </div>
      }
    </section>
  `,
})
export class WhatsMissing {
  private readonly suggestions = inject(SuggestionsService);
  private readonly diary = inject(DiaryService);

  readonly date = input.required<string>();
  /** The loaded day; when it changes (something was logged) open suggestions reload. */
  readonly day = input.required<DiaryDay>();
  readonly added = output<void>();

  protected readonly t = da.whatsMissing;
  protected readonly open = signal(false);
  protected readonly data = signal<ProteinSuggestions | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  constructor() {
    effect(() => {
      this.day();
      if (untracked(() => this.open())) void untracked(() => this.load());
    });
  }

  protected text(s: ProteinSuggestions): string {
    return suggestionsText(s);
  }

  protected itemLine(s: ProteinSuggestion): string {
    const line = this.t.item(formatDa(s.grams, 0), formatDa(s.kcal, 0), formatDa(s.protein, 1));
    return s.favorite ? `${line} · ${this.t.favorite}` : line;
  }

  protected toggle(): void {
    const open = !this.open();
    this.open.set(open);
    if (open) void this.load();
  }

  private async load(): Promise<void> {
    const date = this.date();
    this.error.set(null);
    try {
      const data = await this.suggestions.protein(date);
      if (date === this.date()) this.data.set(data);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }

  /** Logs the suggested amount in the meal for the current time (snack on another day). */
  protected async add(s: ProteinSuggestion): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.diary.add({
        date: this.date(),
        meal: this.date() === localDateString() ? mealForTime(new Date()) : 'snack',
        items: [{ foodId: s.food.id, grams: s.grams, logSource: 'search' }],
      });
      this.added.emit();
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
