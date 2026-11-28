import { InjectionToken } from '@angular/core';
import type { Meal, ParseResult } from '@mundfuld/shared';

/**
 * One log made without net (beta "offline", TODO 8.12). `waiting` = not sent yet (also after
 * RATE_LIMITED, with `error`), `ready` = parsed, the review is waiting for the user, `failed` =
 * the server refused it (the user can try again or remove it).
 */
export type QueuedLog = {
  id: string;
  /** The signed-in user who made it; only that user sees or sends it. */
  userId: string;
  kind: 'text' | 'photo';
  text?: string;
  /** The compressed JPEG as bytes (a Blob does not survive every IndexedDB/structuredClone). */
  image?: { bytes: ArrayBuffer; type: string };
  /** The meal chosen by the link (?maaltid=), if any. */
  meal?: Meal;
  /** The local wall-clock time when it was logged ("YYYY-MM-DDTHH:mm"): the server picks the meal. */
  localTime: string;
  /** The diary date the user was logging for. */
  date: string;
  createdAt: number;
  status: 'waiting' | 'ready' | 'failed';
  error?: string;
  errorCode?: string;
  result?: ParseResult;
};

/** The browser's IndexedDB; null where there is none (then the queue lives in memory only). */
export const INDEXED_DB = new InjectionToken<IDBFactory | null>('INDEXED_DB', {
  providedIn: 'root',
  factory: () => (typeof indexedDB === 'undefined' ? null : indexedDB),
});

export type QueueStore = {
  put(item: QueuedLog): Promise<void>;
  get(id: string): Promise<QueuedLog | undefined>;
  list(userId: string): Promise<QueuedLog[]>;
  all(): Promise<QueuedLog[]>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
};

const DB_NAME = 'mundfuld-offline';
const STORE = 'queue';

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function byCreated(a: QueuedLog, b: QueuedLog): number {
  return a.createdAt - b.createdAt;
}

/** The queue in IndexedDB (database "mundfuld-offline", store "queue", index "userId"). */
export function createIdbStore(factory: IDBFactory): QueueStore {
  let opened: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('userId', 'userId');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
    }).catch((err: unknown) => {
      opened = null;
      throw err;
    });
    return opened;
  };
  const run = async <T>(
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> => {
    const db = await open();
    const tx = db.transaction(STORE, mode);
    // Listen before the request runs, so a fast commit is never missed.
    const complete = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
    const [result] = await Promise.all([done(fn(tx.objectStore(STORE))), complete]);
    return result;
  };
  return {
    put: async (item) => {
      await run('readwrite', (s) => s.put(item));
    },
    get: (id) => run('readonly', (s) => s.get(id) as IDBRequest<QueuedLog | undefined>),
    list: async (userId) =>
      (
        await run('readonly', (s) => s.index('userId').getAll(userId) as IDBRequest<QueuedLog[]>)
      ).sort(byCreated),
    all: async () =>
      (await run('readonly', (s) => s.getAll() as IDBRequest<QueuedLog[]>)).sort(byCreated),
    delete: async (id) => {
      await run('readwrite', (s) => s.delete(id));
    },
    clear: async () => {
      await run('readwrite', (s) => s.clear());
    },
  };
}

/** Fallback without IndexedDB (and in specs that don't care): the queue lasts for the page. */
export function createMemoryStore(): QueueStore {
  const items = new Map<string, QueuedLog>();
  return {
    put: async (item) => void items.set(item.id, structuredClone(item)),
    get: async (id) => {
      const item = items.get(id);
      return item ? structuredClone(item) : undefined;
    },
    list: async (userId) =>
      [...items.values()]
        .filter((i) => i.userId === userId)
        .map((i) => structuredClone(i))
        .sort(byCreated),
    all: async () => [...items.values()].map((i) => structuredClone(i)).sort(byCreated),
    delete: async (id) => void items.delete(id),
    clear: async () => items.clear(),
  };
}
