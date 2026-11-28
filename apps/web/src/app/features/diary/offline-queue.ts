import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { type Meal, mealForTime } from '@mundfuld/shared';
import { OfflineQueueService, type QueuedLog } from '../../core/offline/offline-queue.service';
import { da } from '../../shared/i18n/da';
import { Icon } from '../../shared/ui/icon';

const LABEL_MAX = 60;

/**
 * Beta "offline" (TODO 8.12) in the diary: the logs made without net. Waiting ones are sent
 * automatically when the browser is online; a sent one opens the normal review screen
 * (/log?ko=<id>) – nothing reaches the diary before the user has checked it.
 */
@Component({
  selector: 'app-offline-queue',
  imports: [RouterLink, Icon],
  template: `
    @if (queue.items().length) {
      <section aria-labelledby="offline-h" data-testid="offline-queue">
        <header class="mb-2 flex items-baseline justify-between px-1">
          <h2 id="offline-h" class="heading flex items-center gap-2">
            <app-icon name="wifiOff" [size]="18" />{{ t.title }}
          </h2>
          <span class="muted text-[15px] font-semibold" data-testid="offline-count">{{
            t.count(queue.items().length)
          }}</span>
        </header>
        <ul
          class="divide-y divide-[var(--color-line)] overflow-hidden rounded-[20px] border border-[var(--color-line)] bg-[var(--color-surface-raised)]"
        >
          @for (item of queue.items(); track item.id) {
            <li class="flex flex-col gap-1 px-4 py-3" [attr.data-testid]="'queued-' + item.id">
              <div class="flex items-start gap-3">
                <span class="icon-well"
                  ><app-icon [name]="item.kind === 'photo' ? 'camera' : 'keyboard'" [size]="18"
                /></span>
                <div class="min-w-0 flex-1">
                  <p class="truncate font-semibold">{{ label(item) }}</p>
                  <p class="muted text-sm" data-testid="queued-status">{{ status(item) }}</p>
                  @if (item.error) {
                    <p class="field-error text-sm" data-testid="queued-error">{{ item.error }}</p>
                  }
                </div>
              </div>
              <div class="flex flex-wrap gap-4 pl-12">
                @if (item.status === 'ready') {
                  <a
                    class="link inline-flex min-h-11 items-center font-semibold"
                    routerLink="/log"
                    [queryParams]="reviewParams(item)"
                    [attr.aria-label]="t.reviewLabel(label(item))"
                    data-testid="queued-review"
                    >{{ t.review }}</a
                  >
                }
                @if (item.status === 'failed') {
                  <button
                    type="button"
                    class="link min-h-11"
                    data-testid="queued-retry"
                    (click)="retry(item)"
                  >
                    {{ t.retry }}
                  </button>
                }
                <button
                  type="button"
                  class="link min-h-11"
                  data-testid="queued-remove"
                  [disabled]="queue.sending() === item.id"
                  [attr.aria-label]="t.discardLabel(label(item))"
                  (click)="remove(item)"
                >
                  {{ t.discard }}
                </button>
              </div>
            </li>
          }
        </ul>
        <p class="muted mt-2 px-1 text-sm">{{ t.hint }}</p>
      </section>
    }
  `,
})
export class OfflineQueue {
  protected readonly queue = inject(OfflineQueueService);
  protected readonly t = da.offline;

  constructor() {
    void this.queue.refresh().catch(() => undefined);
  }

  protected label(item: QueuedLog): string {
    if (item.kind === 'photo') return this.t.photoItem;
    const text = item.text ?? '';
    return this.t.textItem(text.length > LABEL_MAX ? `${text.slice(0, LABEL_MAX - 1)}…` : text);
  }

  protected status(item: QueuedLog): string {
    if (this.queue.sending() === item.id) return this.t.sending;
    if (item.status === 'ready') return this.t.ready;
    if (item.status === 'waiting') return this.t.waiting;
    return '';
  }

  /** The review opens on the day and meal the item was logged for. */
  protected reviewParams(item: QueuedLog): { ko: string; dato: string; maaltid: Meal } {
    return {
      ko: item.id,
      dato: item.date,
      maaltid: item.meal ?? mealForTime(new Date(item.localTime)),
    };
  }

  protected retry(item: QueuedLog): void {
    void this.queue.retry(item.id).catch(() => undefined);
  }

  protected remove(item: QueuedLog): void {
    void this.queue.remove(item.id).catch(() => undefined);
  }
}
