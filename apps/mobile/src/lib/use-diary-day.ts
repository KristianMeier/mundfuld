import type { DiaryDay } from '@mundfuld/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { da } from '@/i18n/da';
import type { ApiClient } from './api';
import { diaryCache } from './diary-cache';
import { addDays } from './dates';

/**
 * The diary's data without spinners (DESIGN-APP.md "Never a blank screen"):
 * - a day in the cache shows at once (and is refreshed in the background);
 * - a day not cached yet keeps the previous day on screen, marked `stale` (the screen dims
 *   it) until the answer arrives;
 * - after a day loads, the day before and after are fetched quietly, so swiping is instant;
 * - on a cold start today's day comes from the file cache before the network answers.
 */
export function useDiaryDay(
  api: Pick<ApiClient, 'getDiary'>,
  userId: string | null,
  date: string,
  today: string,
) {
  const cache = diaryCache();
  const [shown, setShown] = useState<DiaryDay | null>(() =>
    userId ? cache.get(userId, date) : null,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shownDate = useRef(date);
  shownDate.current = date;
  const prefetched = useRef(new Set<string>());

  // What to draw now: the shown day if it is this date, else this date from the cache, else
  // the previous day (stale).
  const cached = userId && shown?.date !== date ? cache.get(userId, date) : null;
  const day = shown?.date === date ? shown : (cached ?? shown);
  const stale = day !== null && day.date !== date;

  const prefetch = useCallback(
    (d: string) => {
      if (!userId) return;
      for (const near of [addDays(d, -1), addDays(d, 1)]) {
        if (cache.get(userId, near) || prefetched.current.has(near)) continue;
        prefetched.current.add(near);
        api
          .getDiary(near)
          .then((res) => cache.set(userId, res, today))
          .catch(() => prefetched.current.delete(near));
      }
    },
    [api, cache, userId, today],
  );

  const load = useCallback(
    async (d: string) => {
      setLoading(true);
      try {
        const res = await api.getDiary(d);
        if (userId) cache.set(userId, res, today);
        if (d === shownDate.current) {
          setShown(res);
          setError(null);
          prefetch(d);
        }
      } catch (err) {
        if (d === shownDate.current) setError(err instanceof Error ? err.message : da.common.genericError);
      } finally {
        setLoading(false);
      }
    },
    [api, cache, userId, today, prefetch],
  );

  // Cold start: today's day from the file while the network answers.
  useEffect(() => {
    if (!userId || date !== today || cache.get(userId, today)) return;
    let alive = true;
    void cache.restore(userId, today).then((restored) => {
      if (!alive || !restored) return;
      setShown((prev) =>
        prev?.date === restored.date || shownDate.current !== restored.date ? prev : restored,
      );
    });
    return () => {
      alive = false;
    };
    // Only once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  /** Change the shown day locally (e.g. an entry removed before the reload answers). */
  const replace = useCallback(
    (next: DiaryDay) => {
      if (userId) cache.set(userId, next, today);
      setShown(next);
    },
    [cache, userId, today],
  );

  return { day, stale, loading, error, setError, load, replace };
}
