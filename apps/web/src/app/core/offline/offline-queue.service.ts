import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, Injector, inject, signal } from '@angular/core';
import { type Meal, type ParseResult, hasBetaFeature } from '@mundfuld/shared';
import { da } from '../../shared/i18n/da';
import { AuthService } from '../auth/auth.service';
import { apiErrorCode, apiErrorMessage } from '../api/diary.service';
import { LogService } from '../api/log.service';
import { ProfileService } from '../api/profile.service';
import { NetworkService } from './network.service';
import {
  INDEXED_DB,
  type QueueStore,
  type QueuedLog,
  createIdbStore,
  createMemoryStore,
} from './offline-store';

export type { QueuedLog } from './offline-store';

export type EnqueueInput = {
  date: string;
  meal?: Meal;
  localTime: string;
} & ({ kind: 'text'; text: string } | { kind: 'photo'; image: Blob });

/** No answer from the server at all (offline, dead Wi-Fi, DNS …). */
export function isNetworkError(err: unknown): boolean {
  return err instanceof HttpErrorResponse && err.status === 0;
}

/**
 * Beta "offline" (TODO 8.12): text and compressed photos logged without net wait in IndexedDB,
 * per user. When the browser is online again they are sent ONE BY ONE through the normal
 * POST /api/log/parse; the result waits in the queue until the user has checked it on the
 * review screen – nothing reaches the diary without review. Voice is never queued (Scribe
 * needs the net). The whole queue is deleted on logout and account deletion.
 */
@Injectable({ providedIn: 'root' })
export class OfflineQueueService {
  // Resolved lazily: most screens inject this only to clear it or to look up one item.
  private readonly injector = inject(Injector);
  private readonly network = inject(NetworkService);
  private readonly store: QueueStore;
  private readonly _items = signal<QueuedLog[]>([]);
  private readonly _sending = signal<string | null>(null);
  private running: Promise<void> | null = null;
  /** Bumped by clear(): a send that was under way when the queue was cleared is dropped. */
  private generation = 0;

  /** The signed-in user's queued logs, oldest first (after refresh()). */
  readonly items = this._items.asReadonly();
  /** The id of the item being sent right now. */
  readonly sending = this._sending.asReadonly();
  readonly online: () => boolean;

  constructor() {
    const idb = inject(INDEXED_DB);
    this.store = idb ? createIdbStore(idb) : createMemoryStore();
    this.online = this.network.online;
    this.network.onOnline(() => void this.refresh().catch(() => undefined));
  }

  private userId(): string | null {
    return this.injector.get(AuthService).user()?.id ?? null;
  }

  /** The beta switch (Indstillinger → Beta-features → "Log uden net"). */
  enabled(): boolean {
    return hasBetaFeature(this.injector.get(ProfileService).profile(), 'offline');
  }

  /** Reloads the user's queue and, when online, sends what is waiting. */
  async refresh(): Promise<void> {
    await this.reload();
    if (this.network.online() && this.enabled()) await this.flush();
  }

  /** Puts a log in the queue ("Gemt – sendes, når du er online"). */
  async enqueue(input: EnqueueInput): Promise<QueuedLog> {
    const userId = this.userId();
    if (!userId) throw new Error('Not signed in');
    const item: QueuedLog = {
      id: crypto.randomUUID(),
      userId,
      kind: input.kind,
      date: input.date,
      localTime: input.localTime,
      createdAt: Date.now(),
      status: 'waiting',
      ...(input.meal ? { meal: input.meal } : {}),
      ...(input.kind === 'text'
        ? { text: input.text }
        : { image: { bytes: await input.image.arrayBuffer(), type: input.image.type } }),
    };
    await this.store.put(item);
    await this.reload();
    if (this.network.online()) void this.flush().catch(() => undefined);
    return item;
  }

  /** One queued log of the signed-in user (the review screen opens it with ?ko=<id>). */
  async get(id: string): Promise<QueuedLog | undefined> {
    const item = await this.store.get(id);
    return item && item.userId === this.userId() ? item : undefined;
  }

  async remove(id: string): Promise<void> {
    await this.store.delete(id);
    this._items.update((list) => list.filter((i) => i.id !== id));
  }

  /** The review was saved: its queue item is done. */
  async removeByAiRequestId(aiRequestId: string): Promise<void> {
    const all = await this.store.all();
    const done = all.filter((i) => i.result?.aiRequestId === aiRequestId);
    if (done.length === 0) return;
    for (const i of done) await this.store.delete(i.id);
    this._items.update((list) => list.filter((i) => i.result?.aiRequestId !== aiRequestId));
  }

  /** "Prøv igen" on a failed item. */
  async retry(id: string): Promise<void> {
    const item = await this.get(id);
    if (!item || item.status === 'ready') return;
    const { error: _e, errorCode: _c, ...rest } = item;
    await this.store.put({ ...rest, status: 'waiting' });
    await this.refresh();
  }

  /** Logout / account deletion: the queue holds health data, so it all goes (every user). */
  async clear(): Promise<void> {
    this.generation++;
    this._items.set([]);
    await this.store.clear();
  }

  /** Sends the waiting items one by one; a second call while running waits for the first. */
  flush(): Promise<void> {
    this.running ??= this.sendAll().finally(() => (this.running = null));
    return this.running;
  }

  private async reload(): Promise<void> {
    const userId = this.userId();
    const generation = this.generation;
    const list = userId ? await this.store.list(userId) : [];
    if (generation === this.generation) this._items.set(list);
  }

  private async sendAll(): Promise<void> {
    const userId = this.userId();
    if (!userId || !this.enabled()) return;
    const generation = this.generation;
    const tried = new Set<string>();
    while (this.network.online() && generation === this.generation) {
      const next = (await this.store.list(userId)).find(
        (i) => i.status === 'waiting' && !tried.has(i.id),
      );
      if (!next) break;
      tried.add(next.id);
      this._sending.set(next.id);
      let stop = false;
      let updated: QueuedLog;
      try {
        const result = await this.send(next);
        // Only what the review needs stays: the photo is dropped once it has been parsed.
        const { image: _i, error: _e, errorCode: _c, ...rest } = next;
        updated = { ...rest, status: 'ready', result };
      } catch (err) {
        const code = apiErrorCode(err);
        if (isNetworkError(err) || (err instanceof HttpErrorResponse && err.status === 401)) {
          // Still offline (or signed out): stays as it is and is tried on the next "online".
          this._sending.set(null);
          break;
        }
        if (code === 'RATE_LIMITED') {
          // The AI limit: it stays in the queue; the others would hit the same limit.
          updated = {
            ...next,
            error: da.offline.rateLimited(apiErrorMessage(err)),
            errorCode: code,
          };
          stop = true;
        } else {
          updated = {
            ...next,
            status: 'failed',
            error: apiErrorMessage(err),
            ...(code ? { errorCode: code } : {}),
          };
        }
      } finally {
        this._sending.set(null);
      }
      if (generation !== this.generation) break; // cleared (logout) while sending
      await this.store.put(updated);
      await this.reload();
      if (stop) break;
    }
    await this.reload();
  }

  private send(item: QueuedLog): Promise<ParseResult> {
    const log = this.injector.get(LogService);
    const meal = item.meal ? { meal: item.meal } : {};
    if (item.kind === 'photo' && item.image) {
      return log.parseMedia({
        image: new Blob([item.image.bytes], { type: item.image.type }),
        localTime: item.localTime,
        ...meal,
      });
    }
    return log.parseText({ text: item.text ?? '', localTime: item.localTime, ...meal });
  }
}
