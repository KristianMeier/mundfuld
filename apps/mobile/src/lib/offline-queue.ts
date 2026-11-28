import type { Meal, ParseResult } from '@mundfuld/shared';
import { Directory, File, Paths } from 'expo-file-system';
import * as Network from 'expo-network';
import { useSyncExternalStore } from 'react';
import { da } from '@/i18n/da';
import { ApiError, type ApiClient } from './api';

/**
 * Beta "offline" (TODO 8.12) for the app – the same rules as the web's OfflineQueueService:
 * text and compressed photos logged without net wait on the phone, per user. When the phone is
 * online again they are sent ONE BY ONE through the normal POST /api/log/parse; the result waits
 * in the queue until the user has checked it on the review screen ("Tjek og gem") – nothing
 * reaches the diary without review. Voice is never queued (Scribe needs the net). The whole
 * queue (every user's) is deleted on logout and account deletion.
 *
 * Storage: one JSON index plus the JPEGs in `<documents>/offline-queue/` (expo-file-system).
 * Not SecureStore – it is meant for small secrets, not photos. Documents (not caches) so iOS
 * does not purge a waiting log under storage pressure.
 */
export type QueuedLog = {
  id: string;
  /** The signed-in user who made it; only that user sees or sends it. */
  userId: string;
  kind: 'text' | 'photo';
  text?: string;
  /** The compressed JPEG, copied into the queue folder. Deleted once it has been parsed. */
  imageUri?: string;
  meal?: Meal;
  /** Local wall-clock time when it was logged ("YYYY-MM-DDTHH:mm"). */
  localTime: string;
  /** The diary date the user was logging for. */
  date: string;
  createdAt: number;
  status: 'waiting' | 'ready' | 'failed';
  error?: string;
  errorCode?: string;
  result?: ParseResult;
};

export type QueueStore = {
  load(): Promise<QueuedLog[]>;
  save(items: QueuedLog[]): Promise<void>;
  /** Copies a temporary photo into the queue; returns the new uri. */
  keepPhoto(uri: string, id: string): Promise<string>;
  deleteFile(uri: string): void;
  /** Deletes everything (index and photos). */
  clear(): Promise<void>;
};

export type NetworkProbe = {
  isOnline(): Promise<boolean>;
  /** Calls back when the phone comes online; returns the unsubscribe. */
  onOnline(cb: () => void): () => void;
};

/** The queue folder in the app's documents (expo-file-system). */
export function createFileStore(): QueueStore {
  const dir = () => new Directory(Paths.document, 'offline-queue');
  const index = () => new File(dir(), 'queue.json');
  return {
    async load() {
      try {
        const f = index();
        if (!f.exists) return [];
        const parsed: unknown = JSON.parse(await f.text());
        return Array.isArray(parsed) ? (parsed as QueuedLog[]) : [];
      } catch {
        return [];
      }
    },
    async save(items) {
      const d = dir();
      if (!d.exists) d.create({ intermediates: true, idempotent: true });
      index().write(JSON.stringify(items));
    },
    async keepPhoto(uri, id) {
      const d = dir();
      if (!d.exists) d.create({ intermediates: true, idempotent: true });
      const target = new File(d, `${id}.jpg`);
      new File(uri).copy(target);
      return target.uri;
    },
    deleteFile(uri) {
      try {
        const f = new File(uri);
        if (f.exists) f.delete();
      } catch {
        // gone already
      }
    },
    async clear() {
      try {
        const d = dir();
        if (d.exists) d.delete();
      } catch {
        // nothing to clear
      }
    },
  };
}

function offline(s: Network.NetworkState): boolean {
  return s.isConnected === false || s.isInternetReachable === false;
}

/** expo-network: offline when not connected or the internet is known to be unreachable. */
export const expoNetwork: NetworkProbe = {
  async isOnline() {
    try {
      return !offline(await Network.getNetworkStateAsync());
    } catch {
      return true; // unknown: try, and fall back to the queue on a network error
    }
  },
  onOnline(cb) {
    const sub = Network.addNetworkStateListener((s) => {
      if (!offline(s)) cb();
    });
    return () => sub.remove();
  },
};

/** No answer from the server at all (offline, dead Wi-Fi, DNS …) – api.ts maps it to NETWORK. */
export function isNetworkError(err: unknown): boolean {
  return err instanceof ApiError && err.code === 'NETWORK';
}

export type EnqueueInput = {
  userId: string;
  date: string;
  meal?: Meal;
  localTime: string;
} & ({ kind: 'text'; text: string } | { kind: 'photo'; imageUri: string });

type Snapshot = { items: QueuedLog[]; sending: string | null };

let counter = 0;
function newId(): string {
  counter += 1;
  return `${Date.now().toString(36)}-${counter}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createOfflineQueue(store: QueueStore, network: NetworkProbe) {
  let items: QueuedLog[] = [];
  let sending: string | null = null;
  let loaded: Promise<void> | null = null;
  let running: Promise<void> | null = null;
  /** Bumped by clear(): a send under way when the queue was cleared is dropped. */
  let generation = 0;
  let snapshot: Snapshot = { items, sending };
  const listeners = new Set<() => void>();

  function emit() {
    snapshot = { items, sending };
    listeners.forEach((l) => l());
  }
  async function ensureLoaded() {
    loaded ??= store.load().then((list) => {
      items = list;
      emit();
    });
    await loaded;
  }
  async function persist(next: QueuedLog[]) {
    items = next;
    emit();
    await store.save(items);
  }

  async function send(api: ApiClient, item: QueuedLog): Promise<ParseResult> {
    const meal = item.meal ? { meal: item.meal } : {};
    if (item.kind === 'photo' && item.imageUri) {
      return api.parseMedia({
        image: { uri: item.imageUri, name: 'billede.jpg', type: 'image/jpeg' },
        localTime: item.localTime,
        ...meal,
      });
    }
    return api.parseText({ text: item.text ?? '', localTime: item.localTime, ...meal });
  }

  async function sendAll(api: ApiClient, userId: string) {
    await ensureLoaded();
    const gen = generation;
    const tried = new Set<string>();
    while (gen === generation && (await network.isOnline())) {
      const next = items.find(
        (i) => i.userId === userId && i.status === 'waiting' && !tried.has(i.id),
      );
      if (!next) break;
      tried.add(next.id);
      sending = next.id;
      emit();
      let updated: QueuedLog;
      let stop = false;
      try {
        const result = await send(api, next);
        const { error: _e, errorCode: _c, imageUri, ...rest } = next;
        if (imageUri) store.deleteFile(imageUri); // only what the review needs stays
        updated = { ...rest, status: 'ready', result };
      } catch (err) {
        sending = null;
        if (isNetworkError(err) || (err instanceof ApiError && err.status === 401)) {
          emit();
          break; // still offline or signed out: tried again on the next "online"
        }
        const code = err instanceof ApiError ? err.code : undefined;
        const message = err instanceof ApiError ? err.message : da.common.genericError;
        if (code === 'RATE_LIMITED') {
          updated = { ...next, error: da.offline.rateLimited(message), errorCode: code };
          stop = true;
        } else {
          updated = {
            ...next,
            status: 'failed',
            error: message,
            ...(code ? { errorCode: code } : {}),
          };
        }
      }
      sending = null;
      if (gen !== generation) break;
      await persist(items.map((i) => (i.id === updated.id ? updated : i)));
      if (stop) break;
    }
    if (sending !== null) {
      sending = null;
      emit();
    }
  }

  return {
    subscribe(l: () => void) {
      listeners.add(l);
      void ensureLoaded();
      return () => listeners.delete(l);
    },
    snapshot: () => snapshot,
    network,
    async enqueue(input: EnqueueInput): Promise<QueuedLog> {
      await ensureLoaded();
      const id = newId();
      const base = {
        id,
        userId: input.userId,
        kind: input.kind,
        date: input.date,
        localTime: input.localTime,
        createdAt: Date.now(),
        status: 'waiting' as const,
        ...(input.meal ? { meal: input.meal } : {}),
      };
      const item: QueuedLog =
        input.kind === 'text'
          ? { ...base, text: input.text }
          : { ...base, imageUri: await store.keepPhoto(input.imageUri, id) };
      await persist([...items, item]);
      return item;
    },
    async get(id: string, userId: string): Promise<QueuedLog | undefined> {
      await ensureLoaded();
      return items.find((i) => i.id === id && i.userId === userId);
    },
    async remove(id: string): Promise<void> {
      await ensureLoaded();
      const item = items.find((i) => i.id === id);
      if (item?.imageUri) store.deleteFile(item.imageUri);
      await persist(items.filter((i) => i.id !== id));
    },
    /** The review was saved: its queue item is done. */
    async removeByAiRequestId(aiRequestId: string): Promise<void> {
      await ensureLoaded();
      if (!items.some((i) => i.result?.aiRequestId === aiRequestId)) return;
      await persist(items.filter((i) => i.result?.aiRequestId !== aiRequestId));
    },
    /** "Prøv igen" on a failed item. */
    async retry(api: ApiClient, id: string, userId: string): Promise<void> {
      await ensureLoaded();
      const {
        error: _e,
        errorCode: _c,
        ...rest
      } = items.find((i) => i.id === id) ?? ({} as QueuedLog);
      if (!rest.id || rest.status === 'ready') return;
      await persist(items.map((i) => (i.id === id ? { ...rest, status: 'waiting' } : i)));
      await this.flush(api, userId);
    },
    /** Sends the user's waiting items one by one; a second call while running waits for it. */
    flush(api: ApiClient, userId: string): Promise<void> {
      running ??= sendAll(api, userId).finally(() => {
        running = null;
      });
      return running;
    },
    /** Logout / account deletion: the queue holds health data, so it all goes. */
    async clear(): Promise<void> {
      generation += 1;
      items = [];
      sending = null;
      loaded = Promise.resolve();
      emit();
      await store.clear();
    },
  };
}

export type OfflineQueue = ReturnType<typeof createOfflineQueue>;

/** The app's queue (one per app run). Tests replace it with setOfflineQueue(). */
let queue: OfflineQueue | null = null;
export function offlineQueue(): OfflineQueue {
  queue ??= createOfflineQueue(createFileStore(), expoNetwork);
  return queue;
}
export function setOfflineQueue(q: OfflineQueue | null): void {
  queue = q;
}

/** The signed-in user's queued logs (oldest first) and the one being sent. */
export function useOfflineQueue(
  userId: string | null | undefined,
): Snapshot & { queue: OfflineQueue } {
  const q = offlineQueue();
  const snap = useSyncExternalStore(q.subscribe, q.snapshot);
  return {
    queue: q,
    sending: snap.sending,
    items: userId ? snap.items.filter((i) => i.userId === userId) : [],
  };
}
