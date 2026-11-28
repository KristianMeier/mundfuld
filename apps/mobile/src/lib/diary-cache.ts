import { DiaryDay } from '@mundfuld/shared';
import { Directory, File, Paths } from 'expo-file-system';

/**
 * "Never a blank screen" (DESIGN-APP.md): the diary shows a cached day at once and refreshes
 * it in the background (stale-while-revalidate). Days live in memory per signed-in user;
 * today's day is also kept in one small JSON file so a cold start shows it instantly.
 *
 * The file is in the app's **cache** directory (not backed up to iCloud, may be purged by iOS
 * – fine for a cache) and holds one day of the user's own diary. It is deleted on logout,
 * account deletion and demo end (`SessionProvider.signOut`).
 */

/** Where today's day is persisted; injectable so tests never touch the file system. */
export type DiaryCacheStorage = {
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
  remove(): Promise<void>;
};

type Persisted = { userId: string; date: string; day: unknown };

export function createFileStorage(): DiaryCacheStorage {
  const dir = () => new Directory(Paths.cache, 'diary-cache');
  const file = () => new File(dir(), 'today.json');
  return {
    async read() {
      try {
        const f = file();
        return f.exists ? await f.text() : null;
      } catch {
        return null;
      }
    },
    async write(text) {
      const d = dir();
      if (!d.exists) d.create({ intermediates: true, idempotent: true });
      file().write(text);
    },
    async remove() {
      try {
        const d = dir();
        if (d.exists) d.delete();
      } catch {
        // nothing to remove
      }
    },
  };
}

export type DiaryCache = {
  /** The cached day for this user (memory only). */
  get(userId: string, date: string): DiaryDay | null;
  /** Remember a fresh day; today's day is also written to the file. */
  set(userId: string, day: DiaryDay, today: string): void;
  /** Cold start: today's day from the file, when it belongs to this user and is today's. */
  restore(userId: string, today: string): Promise<DiaryDay | null>;
  /** Logout: forget everything, in memory and on disk. */
  clear(): Promise<void>;
};

export function createDiaryCache(storage: DiaryCacheStorage, maxDays = 14): DiaryCache {
  let owner: string | null = null;
  // Map keeps insertion order: the oldest-set day is dropped first.
  const days = new Map<string, DiaryDay>();
  // Bumped on clear(): a write that was in flight at logout does not resurrect the file.
  let generation = 0;

  function own(userId: string) {
    if (owner !== userId) {
      owner = userId;
      days.clear();
    }
  }

  return {
    get(userId, date) {
      return owner === userId ? (days.get(date) ?? null) : null;
    },
    set(userId, day, today) {
      own(userId);
      days.delete(day.date);
      days.set(day.date, day);
      while (days.size > maxDays) {
        const oldest = days.keys().next().value;
        if (oldest === undefined) break;
        days.delete(oldest);
      }
      if (day.date === today) {
        const gen = generation;
        const payload: Persisted = { userId, date: day.date, day };
        void Promise.resolve().then(() => {
          if (gen !== generation) return;
          return storage.write(JSON.stringify(payload)).catch(() => undefined);
        });
      }
    },
    async restore(userId, today) {
      const inMemory = owner === userId ? days.get(today) : undefined;
      if (inMemory) return inMemory;
      const gen = generation;
      const text = await storage.read().catch(() => null);
      if (!text || gen !== generation) return null;
      try {
        const parsed = JSON.parse(text) as Partial<Persisted>;
        if (parsed.userId !== userId || parsed.date !== today) return null;
        const day = DiaryDay.safeParse(parsed.day);
        if (!day.success) return null;
        // Only fill the memory cache if nothing fresher arrived meanwhile.
        own(userId);
        if (!days.has(today)) days.set(today, day.data);
        return days.get(today) ?? day.data;
      } catch {
        return null;
      }
    },
    async clear() {
      generation += 1;
      owner = null;
      days.clear();
      await storage.remove().catch(() => undefined);
    },
  };
}

let instance: DiaryCache | null = null;

/** The app's diary cache (file-backed); tests install their own with setDiaryCache(). */
export function diaryCache(): DiaryCache {
  instance ??= createDiaryCache(createFileStorage());
  return instance;
}

export function setDiaryCache(cache: DiaryCache | null): void {
  instance = cache;
}

/** A storage that only lives in memory (tests). */
export function memoryStorage(initial: string | null = null): DiaryCacheStorage & {
  text: string | null;
} {
  const s = {
    text: initial,
    async read() {
      return s.text;
    },
    async write(text: string) {
      s.text = text;
    },
    async remove() {
      s.text = null;
    },
  };
  return s;
}
