import type { HistoryResponse } from '@mundfuld/shared';
import { Directory, File, Paths } from 'expo-file-system';

export type HistoryRange = 'week' | 'month';

/** What Historik remembers between launches, per user (DESIGN-APP.md: never a spinner page). */
export type StoredHistory = {
  /** Uge or Måned – the tab opens on the one used last. */
  range: HistoryRange;
  /** The last loaded periods, keyed by their first day (a few per range). */
  periods: Record<string, HistoryResponse>;
};

export type HistoryCacheBackend = {
  read(userId: string): string | null;
  write(userId: string, json: string): void;
  clear(): void;
};

/** How many periods are kept in all, half per range (this week/month and a few you browsed to). */
const MAX_PERIODS = 8;

/**
 * Small JSON files in the app's cache folder (`<caches>/history/<userId>.json`). Caches, not
 * documents: iOS may purge them, and then the tab simply loads again. Daily totals are health
 * data, so all files go on logout and account deletion (SessionProvider.signOut).
 */
export const fileHistoryBackend: HistoryCacheBackend = {
  read(userId) {
    try {
      const f = new File(new Directory(Paths.cache, 'history'), `${safeName(userId)}.json`);
      return f.exists ? f.textSync() : null;
    } catch {
      return null;
    }
  },
  write(userId, json) {
    try {
      const dir = new Directory(Paths.cache, 'history');
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
      new File(dir, `${safeName(userId)}.json`).writeSync(json);
    } catch {
      // Not remembered – the tab loads from the API next time.
    }
  },
  clear() {
    try {
      const dir = new Directory(Paths.cache, 'history');
      if (dir.exists) dir.delete();
    } catch {
      // nothing to clear
    }
  },
};

let backend: HistoryCacheBackend = fileHistoryBackend;

/** Tests swap in an in-memory backend. */
export function setHistoryCacheBackend(b: HistoryCacheBackend): void {
  backend = b;
}

function safeName(userId: string): string {
  return userId.replace(/[^A-Za-z0-9_-]/g, '_');
}

function isStored(v: unknown): v is StoredHistory {
  if (!v || typeof v !== 'object') return false;
  const o = v as Partial<StoredHistory>;
  return (o.range === 'week' || o.range === 'month') && !!o.periods && typeof o.periods === 'object';
}

export const historyCache = {
  read(userId: string): StoredHistory | null {
    const json = backend.read(userId);
    if (!json) return null;
    try {
      const parsed: unknown = JSON.parse(json);
      return isStored(parsed) ? parsed : null;
    } catch {
      return null;
    }
  },
  /** Remembers a loaded period (and the range); keeps the newest MAX_PERIODS. */
  save(userId: string, range: HistoryRange, from: string, data: HistoryResponse): void {
    const before = historyCache.read(userId);
    const periods = { ...(before?.periods ?? {}), [key(range, from)]: data };
    // The newest per range (keys sort by date within a range).
    const all = Object.keys(periods).sort().reverse();
    const keys = (['week', 'month'] as const).flatMap((r) =>
      all.filter((k) => k.startsWith(`${r}:`)).slice(0, MAX_PERIODS / 2),
    );
    const kept: Record<string, HistoryResponse> = {};
    for (const k of keys) {
      const p = periods[k];
      if (p) kept[k] = p;
    }
    backend.write(userId, JSON.stringify({ range, periods: kept } satisfies StoredHistory));
  },
  setRange(userId: string, range: HistoryRange): void {
    const before = historyCache.read(userId);
    backend.write(
      userId,
      JSON.stringify({ range, periods: before?.periods ?? {} } satisfies StoredHistory),
    );
  },
  clear(): void {
    backend.clear();
  },
};

/** "week:2026-11-23" / "month:2026-11-01". */
export function key(range: HistoryRange, from: string): string {
  return `${range}:${from}`;
}
