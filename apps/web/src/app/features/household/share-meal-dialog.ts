import { Component, type ElementRef, inject, output, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { HouseholdMember, Meal } from '@mundfuld/shared';
import { apiErrorMessage } from '../../core/api/diary.service';
import { HouseholdService } from '../../core/api/household.service';
import { da } from '../../shared/i18n/da';

/**
 * "Del med …" (beta "household"): pick members of the household and send them one diary meal
 * as a suggestion. The server copies the meal; nothing lands in their diary until they save.
 */
@Component({
  selector: 'app-share-meal-dialog',
  imports: [RouterLink],
  template: `
    <dialog
      #dialog
      class="m-auto w-[min(460px,calc(100vw-2rem))] rounded-[24px] max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)] border border-[var(--color-line)] bg-[var(--color-surface-raised)] p-0 text-[var(--color-ink)]"
      aria-labelledby="share-meal-title"
      (close)="meal.set(null)"
    >
      @if (meal(); as m) {
        <form class="flex flex-col gap-4 p-6" (submit)="$event.preventDefault(); send()">
          <h2 id="share-meal-title" class="heading">{{ t.shareTitle(mealName(m)) }}</h2>
          <p class="muted text-sm">{{ t.shareText2 }}</p>
          @if (members(); as list) {
            @if (list.length === 0) {
              <p class="text-sm" data-testid="share-no-members">{{ t.alone }}</p>
              <a class="link text-sm" routerLink="/indstillinger" (click)="close()">{{
                t.invite
              }}</a>
            } @else {
              <fieldset class="flex flex-col gap-2">
                <legend class="label">{{ t.shareWith }}</legend>
                @for (member of list; track member.id) {
                  <label class="flex items-center gap-3">
                    <input
                      type="checkbox"
                      [checked]="selected().has(member.id)"
                      (change)="toggle(member.id)"
                      data-role="share-member"
                    />
                    <span class="font-medium">{{ member.firstName }}</span>
                  </label>
                }
              </fieldset>
            }
          } @else {
            <p class="muted text-sm">{{ t.loading }}</p>
          }
          @if (error()) {
            <p class="alert" role="alert">{{ error() }}</p>
          }
          <div class="flex gap-3">
            <button type="button" class="btn-secondary ml-auto" (click)="close()">
              {{ t.shareCancel }}
            </button>
            <button
              type="submit"
              class="btn-primary w-auto px-6"
              [disabled]="busy() || !members()?.length"
              data-testid="share-send"
            >
              {{ busy() ? da.common.loading : t.shareSend }}
            </button>
          </div>
        </form>
      }
    </dialog>
  `,
})
export class ShareMealDialog {
  private readonly api = inject(HouseholdService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly da = da;
  protected readonly t = da.household;
  protected readonly meal = signal<Meal | null>(null);
  private date = '';
  protected readonly members = signal<HouseholdMember[] | null>(null);
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The confirmation after a successful send (“Sendt til Bo ✓”). */
  readonly shared = output<string>();

  protected mealName(m: Meal): string {
    return da.diary.meals[m];
  }

  async open(date: string, meal: Meal): Promise<void> {
    this.date = date;
    this.meal.set(meal);
    this.error.set(null);
    this.members.set(null);
    this.selected.set(new Set());
    this.dialog().nativeElement.showModal();
    try {
      const others = (await this.api.get()).household?.members.filter((m) => !m.isMe) ?? [];
      this.members.set(others);
      // A pair is the common case: pre-select the only other member.
      if (others.length === 1) this.selected.set(new Set([others[0]?.id ?? '']));
    } catch (err) {
      this.members.set([]);
      this.error.set(apiErrorMessage(err));
    }
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  protected toggle(id: string): void {
    const next = new Set(this.selected());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.selected.set(next);
  }

  protected async send(): Promise<void> {
    const meal = this.meal();
    const ids = [...this.selected()];
    if (!meal) return;
    if (ids.length === 0) {
      this.error.set(this.t.shareNone);
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.share(this.date, meal, ids);
      const names = (this.members() ?? [])
        .filter((m) => ids.includes(m.id))
        .map((m) => m.firstName);
      this.shared.emit(this.t.shared(names.join(' og ')));
      this.close();
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
